import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, extname, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { imagesIn } from "@quizzie/contract";
import { loadConfig } from "../config.ts";
import { createDatabase } from "../db/client.ts";
import { getMaxQuestionsPerQuiz } from "../quizzes.ts";
import { type ExtractionFile, type ExtractionResult, extractQuiz } from "./extraction.ts";
import { loadPrompt } from "./prompts.ts";
import { createAiProvider } from "./providers.ts";
import { recordCallsIn } from "./record-calls.ts";

const MEDIA_TYPES: Record<string, { kind: "pdf" | "image"; mediaType: string }> = {
  ".pdf": { kind: "pdf", mediaType: "application/pdf" },
  ".png": { kind: "image", mediaType: "image/png" },
  ".jpg": { kind: "image", mediaType: "image/jpeg" },
  ".jpeg": { kind: "image", mediaType: "image/jpeg" },
  ".webp": { kind: "image", mediaType: "image/webp" },
  ".gif": { kind: "image", mediaType: "image/gif" },
};

const USAGE = `Usage: pnpm ai:compare <folder> --models <model,model,...> [options]

Each PDF or image in <folder> is one quiz. A subfolder is one quiz made from every file in it.

Options:
  --models <list>         OpenRouter model ids, comma-separated (required)
  --prompt <file>         Use this prompt instead of the built-in quiz-extraction.md
  --max-questions <n>     Defaults to the app's maximum questions per quiz
  --concurrency <n>       How many calls run at once (default 2)
  --out <folder>          Where to save replies and the report (default ai-runs/<time>)`;

type Quiz = { name: string; files: ExtractionFile[] };
type Row = { quiz: string; model: string; result: ExtractionResult };

function fail(message: string): never {
  console.error(`${message}\n\n${USAGE}`);
  process.exit(1);
}

async function readQuizFile(path: string): Promise<ExtractionFile | null> {
  const type = MEDIA_TYPES[extname(path).toLowerCase()];
  if (!type) return null;
  return { ...type, filename: basename(path), data: await readFile(path), pageCount: null };
}

async function findQuizzes(folder: string): Promise<{ quizzes: Quiz[]; skipped: string[] }> {
  const quizzes: Quiz[] = [];
  const skipped: string[] = [];
  for (const entry of (await readdir(folder, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith(".")) continue;
    const path = join(folder, entry.name);
    if (entry.isDirectory()) {
      const names = (await readdir(path)).filter((name) => !name.startsWith(".")).sort();
      const files: ExtractionFile[] = [];
      for (const name of names) {
        const file = await readQuizFile(join(path, name));
        if (file) files.push(file);
        else skipped.push(join(entry.name, name));
      }
      if (files.length > 0) quizzes.push({ name: entry.name, files });
    } else {
      const file = await readQuizFile(path);
      if (file) quizzes.push({ name: basename(entry.name, extname(entry.name)), files: [file] });
      else skipped.push(entry.name);
    }
  }
  return { quizzes, skipped };
}

async function inParallel<T>(items: T[], limit: number, run: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      if (item !== undefined) await run(item);
    }
  });
  await Promise.all(workers);
}

function slug(model: string): string {
  return model.replace(/[^a-zA-Z0-9.-]+/g, "_");
}

function money(value: number): string {
  return value === 0 ? "-" : `$${value.toFixed(4)}`;
}

function summarise(row: Row) {
  const { result } = row;
  const cost = result.calls.reduce((sum, call) => sum + (call.usage.costUsd ?? 0), 0);
  const seconds = result.calls.reduce((sum, call) => sum + call.durationMs, 0) / 1000;
  const questions = result.ok ? result.response.questions : [];
  const withImages =
    questions.filter((q) => imagesIn(q).length > 0).length +
    (result.ok ? result.response.contexts.filter((c) => imagesIn(c).length > 0).length : 0);
  return {
    quiz: row.quiz,
    model: row.model,
    outcome: result.ok ? "passed" : "failed",
    questions: result.ok ? String(questions.length) : "-",
    withImages: result.ok ? String(withImages) : "-",
    calls: String(result.calls.length),
    cost: money(cost),
    time: `${seconds.toFixed(1)}s`,
    detail: result.ok ? "" : [result.reason, ...result.problems.slice(0, 5)].join(" | "),
  };
}

function table(rows: ReturnType<typeof summarise>[]): string {
  const header = ["Quiz", "Model", "Result", "Questions", "With images", "Calls", "Cost", "Time"];
  const lines = rows.map((r) => [r.quiz, r.model, r.outcome, r.questions, r.withImages, r.calls, r.cost, r.time]);
  return [
    `| ${header.join(" | ")} |`,
    `|${header.map(() => "---").join("|")}|`,
    ...lines.map((line) => `| ${line.join(" | ")} |`),
  ].join("\n");
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    models: { type: "string" },
    prompt: { type: "string" },
    "max-questions": { type: "string" },
    concurrency: { type: "string", default: "2" },
    out: { type: "string" },
  },
});

const startDir = process.env.INIT_CWD ?? process.cwd();
const repoRoot = resolve(import.meta.dirname, "..", "..", "..", "..");
const [folderArg] = positionals;
if (!folderArg) fail("Give a folder of quiz files.");
const models = (values.models ?? "")
  .split(",")
  .map((model) => model.trim())
  .filter(Boolean);
if (models.length === 0) fail("Give at least one model with --models.");
const concurrency = Number(values.concurrency);
if (!Number.isInteger(concurrency) || concurrency < 1) fail("--concurrency must be a whole number of 1 or more.");

const folder = resolve(startDir, folderArg);
if (!(await stat(folder).catch(() => null))?.isDirectory()) fail(`${folder} is not a folder.`);

const config = loadConfig();
if (!config.ai) fail("AI isn't set up. Set AI_PROVIDER and the provider's key in apps/api/.env.");
const provider = createAiProvider(config.ai);
const prompt = values.prompt ? loadPrompt(resolve(startDir, values.prompt)) : undefined;
const { db, pool } = createDatabase(config.databaseUrl);

try {
  const maxQuestions = values["max-questions"] ? Number(values["max-questions"]) : await getMaxQuestionsPerQuiz(db);
  if (!Number.isInteger(maxQuestions) || maxQuestions < 1) fail("--max-questions must be a whole number of 1 or more.");

  const { quizzes, skipped } = await findQuizzes(folder);
  if (skipped.length > 0) console.warn(`Skipped files that aren't PDF, PNG, JPEG, WebP or GIF: ${skipped.join(", ")}`);
  if (quizzes.length === 0) fail(`No PDF or image files in ${folder}.`);

  const outDir = values.out
    ? resolve(startDir, values.out)
    : join(repoRoot, "ai-runs", new Date().toISOString().replace(/[:.]/g, "-"));
  await mkdir(outDir, { recursive: true });

  const record = recordCallsIn(db, { origin: "comparison", kind: "extraction", accountId: null });
  const tasks = quizzes.flatMap((quiz) => models.map((model) => ({ quiz, model })));
  const rows: Row[] = [];
  console.log(`Running ${tasks.length} extractions (${quizzes.length} quizzes × ${models.length} models)…`);

  await inParallel(tasks, concurrency, async ({ quiz, model }) => {
    const result = await extractQuiz(
      { provider, maxOutputTokens: config.ai?.maxOutputTokens ?? 32000, recordCall: record },
      { model, files: quiz.files, maxQuestions, prompt },
    );
    rows.push({ quiz: quiz.name, model, result });
    const quizDir = join(outDir, quiz.name);
    await mkdir(quizDir, { recursive: true });
    const last = result.calls.at(-1);
    const saved = result.ok ? result.response : (last?.response ?? last?.replyText ?? null);
    if (saved !== null) {
      const name = result.ok ? `${slug(model)}.json` : `${slug(model)}.failed.json`;
      await writeFile(join(quizDir, name), `${JSON.stringify(saved, null, 2)}\n`);
    }
    console.log(`${result.ok ? "passed" : "failed"}  ${quiz.name}  ${model}`);
  });

  const order = new Map(tasks.map((task, index) => [`${task.quiz.name}\u0000${task.model}`, index]));
  rows.sort((a, b) => (order.get(`${a.quiz}\u0000${a.model}`) ?? 0) - (order.get(`${b.quiz}\u0000${b.model}`) ?? 0));
  const summaries = rows.map(summarise);

  const capabilityLines = await Promise.all(
    models.map(async (model) => {
      const result = rows.find((row) => row.model === model)?.result;
      const found = result?.capabilities;
      if (!found) return `- ${model}: not available`;
      const pdf = found.readsPdf ? "reads PDFs itself" : "PDFs converted to text by OpenRouter";
      const json =
        result?.schemaSent === "as_output_format"
          ? "schema enforced"
          : found.enforcesJsonSchema
            ? "schema rejected, so sent in the prompt"
            : "schema in the prompt";
      return `- ${model}: ${pdf}; ${json}`;
    }),
  );
  const failures = summaries.filter((row) => row.detail).map((row) => `- ${row.quiz}, ${row.model}: ${row.detail}`);
  const report = [
    `# Extraction comparison`,
    "",
    `Folder: ${relative(repoRoot, folder) || folder}`,
    `Prompt: ${prompt?.version ?? "built-in quiz-extraction"}`,
    `Maximum questions: ${maxQuestions}`,
    "",
    "## Models",
    "",
    ...capabilityLines,
    "",
    "## Results",
    "",
    table(summaries),
    ...(failures.length > 0 ? ["", "## Failures", "", ...failures] : []),
    "",
  ].join("\n");
  await writeFile(join(outDir, "report.md"), report);
  console.log(`\n${table(summaries)}\n`);
  if (failures.length > 0) console.log(`${failures.join("\n")}\n`);
  console.log(`Replies and report saved in ${relative(startDir, outDir) || outDir}`);
} finally {
  await pool.end();
}
