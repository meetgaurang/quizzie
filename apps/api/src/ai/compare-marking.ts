import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { extractionResponseShape } from "@quizzie/contract";
import { loadConfig } from "../config.ts";
import { createDatabase } from "../db/client.ts";
import { inParallel, markdownTable, money, parseModels, slug } from "./compare-shared.ts";
import { type GradingOutcome, gradeAnswers } from "./grading.ts";
import { buildMarkingQuiz, type Decision, decisionsFor, type MarkingQuiz, markingCasesSchema } from "./marking-eval.ts";
import { loadPrompt } from "./prompts.ts";
import { createAiProvider } from "./providers.ts";
import { recordCallsIn } from "./record-calls.ts";

const USAGE = `Usage: pnpm ai:compare-marking --models <model,model,...> [options]

Each model marks the answers in a test set, and its marks are compared with the expected ones.

Options:
  --models <list>         OpenRouter model ids, comma-separated (required)
  --answers <file>        The test set (default apps/api/evals/marking.json)
  --runs <n>              How many times each model marks the whole set, to see if it's consistent (default 1)
  --prompt <file>         Use this prompt instead of the built-in answer-grading.md
  --concurrency <n>       How many calls run at once (default 2)
  --out <folder>          Where to save replies and the report (default ai-runs/<time>-marking)`;

type Row = { model: string; run: number; quiz: MarkingQuiz; outcome: GradingOutcome };

function fail(message: string): never {
  console.error(`${message}\n\n${USAGE}`);
  process.exit(1);
}

function wholeNumber(value: string | undefined, name: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) fail(`${name} must be a whole number of 1 or more.`);
  return parsed;
}

function share(agreed: number, total: number): string {
  return total === 0 ? "-" : `${agreed}/${total} (${Math.round((agreed / total) * 100)}%)`;
}

function count(value: number): string {
  return Math.round(value).toLocaleString("en-AU");
}

function decisionsOf(rows: Row[]): (Decision & { run: number })[] {
  return rows.flatMap((row) =>
    row.quiz.cases.flatMap((answer) =>
      decisionsFor(answer, row.outcome.graded.get(answer.id)).map((decision) => ({ ...decision, run: row.run })),
    ),
  );
}

function summarise(model: string, rows: Row[], runs: number) {
  const decisions = decisionsOf(rows);
  const marks = decisions.filter((decision) => decision.kind === "mark");
  const flags = decisions.filter((decision) => decision.kind === "flag");
  const byKey = Map.groupBy(marks, (decision) => decision.key);
  const steady = [...byKey.values()].filter(
    (all) => all.every((decision) => decision.got !== null) && new Set(all.map((decision) => decision.got)).size === 1,
  ).length;
  const calls = rows.flatMap((row) => row.outcome.calls);
  const total = (pick: (call: (typeof calls)[number]) => number | null) =>
    calls.reduce((sum, call) => sum + (pick(call) ?? 0), 0) / runs;
  return {
    model,
    marks: share(marks.filter((decision) => decision.agreed).length, marks.length),
    flags: share(flags.filter((decision) => decision.agreed).length, flags.length),
    steady: runs > 1 ? share(steady, byKey.size) : "-",
    failed: String(rows.reduce((sum, row) => sum + row.outcome.failed.size, 0)),
    calls: String(calls.length),
    input: count(total((call) => call.usage.inputTokens)),
    output: count(total((call) => call.usage.outputTokens)),
    cost: money(total((call) => call.usage.costUsd)),
    time: `${(total((call) => call.durationMs) / 1000).toFixed(1)}s`,
  };
}

function misses(model: string, rows: Row[], runs: number): string[] {
  const decisions = decisionsOf(rows);
  const byKey = Map.groupBy(decisions, (decision) => decision.key);
  return [...byKey.entries()].flatMap(([key, all]) => {
    if (all.every((decision) => decision.agreed)) return [];
    const got = Array.from({ length: runs }, (_, index) => {
      const found = all.find((decision) => decision.run === index + 1);
      return found?.got ?? "not marked";
    });
    return [`- ${model}, ${key}: expected ${all[0]?.expected}, got ${got.join(", ")}`];
  });
}

const { values } = parseArgs({
  options: {
    models: { type: "string" },
    answers: { type: "string" },
    runs: { type: "string", default: "1" },
    prompt: { type: "string" },
    concurrency: { type: "string", default: "2" },
    out: { type: "string" },
  },
});

const startDir = process.env.INIT_CWD ?? process.cwd();
const repoRoot = resolve(import.meta.dirname, "..", "..", "..", "..");
const models = parseModels(values.models);
if (models.length === 0) fail("Give at least one model with --models.");
const runs = wholeNumber(values.runs, "--runs");
const concurrency = wholeNumber(values.concurrency, "--concurrency");
const answersFile = values.answers
  ? resolve(startDir, values.answers)
  : join(repoRoot, "apps", "api", "evals", "marking.json");

const cases = markingCasesSchema.parse(JSON.parse(await readFile(answersFile, "utf8")));
const quizzes = await Promise.all(
  cases.quizzes.map(async ({ sample, answers }) => {
    const path = join(repoRoot, "packages", "contract", "samples", `${sample}.json`);
    const response = extractionResponseShape.parse(JSON.parse(await readFile(path, "utf8")));
    return buildMarkingQuiz(sample, response, answers);
  }),
);
const answerCount = quizzes.reduce((sum, quiz) => sum + quiz.cases.length, 0);

const config = loadConfig();
if (!config.ai) fail("AI isn't set up. Set AI_PROVIDER and the provider's key in apps/api/.env.");
const provider = createAiProvider(config.ai);
const prompt = values.prompt ? loadPrompt(resolve(startDir, values.prompt)) : undefined;
const { db, pool } = createDatabase(config.databaseUrl);

try {
  const outDir = values.out
    ? resolve(startDir, values.out)
    : join(repoRoot, "ai-runs", `${new Date().toISOString().replace(/[:.]/g, "-")}-marking`);
  await mkdir(outDir, { recursive: true });

  const record = recordCallsIn(db, { origin: "comparison", kind: "grading", accountId: null });
  const tasks = models.flatMap((model) =>
    Array.from({ length: runs }, (_, index) => quizzes.map((quiz) => ({ model, run: index + 1, quiz }))).flat(),
  );
  const rows: Row[] = [];
  console.log(
    `Marking ${answerCount} answers in ${quizzes.length} calls, ${runs} time(s) with each of ${models.length} models…`,
  );

  await inParallel(tasks, concurrency, async ({ model, run, quiz }) => {
    const outcome = await gradeAnswers(
      { provider, maxOutputTokens: config.ai?.maxOutputTokens ?? 32000, recordCall: record },
      { model, request: quiz.request, prompt },
    );
    rows.push({ model, run, quiz, outcome });
    const modelDir = join(outDir, slug(model));
    await mkdir(modelDir, { recursive: true });
    const saved = { graded: Object.fromEntries(outcome.graded), failed: Object.fromEntries(outcome.failed) };
    await writeFile(join(modelDir, `run-${run}-${quiz.sample}.json`), `${JSON.stringify(saved, null, 2)}\n`);
    console.log(
      `${outcome.failed.size === 0 ? "marked" : `${outcome.failed.size} not marked`}  ${model}  run ${run}  ${quiz.sample}`,
    );
  });

  const summaries = models.map((model) =>
    summarise(
      model,
      rows.filter((row) => row.model === model),
      runs,
    ),
  );
  const table = markdownTable(
    [
      "Model",
      "Marks agreed",
      "Flags right",
      "Same every run",
      "Not marked",
      "Calls",
      "Input tokens",
      "Output tokens",
      "Cost",
      "Time",
    ],
    summaries.map((s) => [s.model, s.marks, s.flags, s.steady, s.failed, s.calls, s.input, s.output, s.cost, s.time]),
  );
  const missed = models.flatMap((model) =>
    misses(
      model,
      rows.filter((row) => row.model === model),
      runs,
    ),
  );
  const report = [
    "# Marking comparison",
    "",
    `Answers: ${relative(repoRoot, answersFile) || answersFile} (${answerCount} answers in ${quizzes.length} calls)`,
    `Prompt: ${prompt?.version ?? "built-in answer-grading"}`,
    `Runs: ${runs}`,
    "",
    "Marks agreed and flags right count every run. Same every run counts the marks that were identical in every run.",
    "Calls are the total; tokens, cost and time are for one run over all the answers.",
    "",
    table,
    ...(missed.length > 0 ? ["", "## Marks that differ from the expected ones", "", ...missed] : []),
    "",
  ].join("\n");
  await writeFile(join(outDir, "report.md"), report);
  console.log(`\n${table}\n`);
  if (missed.length > 0) console.log(`${missed.join("\n")}\n`);
  console.log(`Replies and report saved in ${relative(startDir, outDir) || outDir}`);
} finally {
  await pool.end();
}
