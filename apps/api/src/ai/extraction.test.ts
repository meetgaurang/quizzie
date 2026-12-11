import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase } from "../db/client.ts";
import { runMigrations } from "../db/migrate.ts";
import { aiCalls } from "../db/schema.ts";
import { type ExtractionFile, extractQuiz, SCHEMA_NAME } from "./extraction.ts";
import { builtInPrompt } from "./prompts.ts";
import { type AiProvider, AiProviderError, type AiReply, type AiRequest, type ModelCapabilities } from "./provider.ts";
import { recordCallsIn } from "./record-calls.ts";

const sample = readFileSync(
  join(import.meta.dirname, "..", "..", "..", "..", "packages", "contract", "samples", "photosynthesis.json"),
  "utf8",
);

const file: ExtractionFile = {
  kind: "pdf",
  filename: "photosynthesis.pdf",
  mediaType: "application/pdf",
  data: Buffer.from("%PDF-1.7"),
  pageCount: null,
};

const enforcing: ModelCapabilities = {
  readsPdf: true,
  readsImages: true,
  enforcesJsonSchema: true,
  maxOutputTokens: null,
};
const usage = { inputTokens: 1000, cachedInputTokens: 0, outputTokens: 500, costUsd: 0.01 };

type Step = string | Partial<AiReply> | AiProviderError;

function fakeProvider(steps: Step[], capabilities: ModelCapabilities = enforcing) {
  const requests: AiRequest[] = [];
  const provider: AiProvider = {
    name: "fake",
    listModels: async () => [],
    async capabilities() {
      return capabilities;
    },
    async complete(request) {
      requests.push({ ...request, messages: [...request.messages] });
      const step = steps.shift();
      if (step === undefined) throw new Error("No more fake replies");
      if (step instanceof AiProviderError) throw step;
      if (typeof step === "string") return { text: step, ending: "complete", usage };
      return { text: "", ending: "complete", usage, ...step };
    },
  };
  return { provider, requests };
}

const noSleep = async () => {};

function run(steps: Step[], capabilities?: ModelCapabilities, sleep: (ms: number) => Promise<void> = noSleep) {
  const fake = fakeProvider(steps, capabilities);
  const result = extractQuiz(
    { provider: fake.provider, maxOutputTokens: 16000, sleep },
    { model: "test/model", files: [file], maxQuestions: 75 },
  );
  return { fake, result };
}

const withoutDuration = JSON.stringify({ ...JSON.parse(sample), duration: null });

describe("extractQuiz", () => {
  it("returns a checked quiz from a valid reply", async () => {
    const { fake, result } = run([sample]);
    const outcome = await result;
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.response.questions).toHaveLength(6);
    expect(outcome.calls).toHaveLength(1);
    expect(outcome.calls[0]).toMatchObject({ attempt: 1, status: "succeeded", provider: "fake", model: "test/model" });
    expect(outcome.calls[0]?.promptVersion).toMatch(/^quiz-extraction@[0-9a-f]{12}$/);

    const [request] = fake.requests;
    expect(request?.jsonSchema?.name).toBe(SCHEMA_NAME);
    expect(request?.files).toEqual([file]);
    expect(request?.system).toContain("at most 75 questions");
    expect(request?.system).not.toContain("{{");
    expect(request?.messages[0]?.text).toContain("s1: photosynthesis.pdf (PDF)");
  });

  it("accepts a reply wrapped in a Markdown fence", async () => {
    const outcome = await run([`\`\`\`json\n${sample}\n\`\`\``]).result;
    expect(outcome.ok).toBe(true);
  });

  it("sends the problems back once and accepts the corrected reply", async () => {
    const { fake, result } = run([withoutDuration, sample]);
    const outcome = await result;
    expect(outcome.ok).toBe(true);
    expect(outcome.calls.map((call) => call.status)).toEqual(["invalid", "succeeded"]);
    expect(outcome.calls[0]?.problems).toContain("An ok result needs a duration");

    const retry = fake.requests[1];
    expect(retry?.messages.map((message) => message.role)).toEqual(["user", "assistant", "user"]);
    expect(retry?.messages[1]?.text).toBe(withoutDuration);
    expect(retry?.messages[2]?.text).toContain("An ok result needs a duration");
  });

  it("fails with the problems when the corrected reply is still wrong", async () => {
    const outcome = await run([withoutDuration, "not json"]).result;
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.calls).toHaveLength(2);
    expect(outcome.problems[0]).toMatch(/^The reply is not valid JSON/);
    expect(outcome.calls[1]?.replyText).toBe("not json");
    expect(outcome.calls[1]?.response).toBeNull();
  });

  it("puts the schema in the prompt for models that don't enforce it", async () => {
    const { fake, result } = run([sample], { ...enforcing, enforcesJsonSchema: false });
    expect((await result).ok).toBe(true);
    const [request] = fake.requests;
    expect(request?.jsonSchema).toBeNull();
    expect(request?.system).toContain("# Output format");
    expect(request?.system).toContain('"anyOf"');
  });

  it("puts the schema in the prompt when the model rejects it as the output format", async () => {
    const { fake, result } = run([new AiProviderError("bad_request", "too many union types"), sample]);
    const outcome = await result;
    expect(outcome).toMatchObject({ ok: true, schemaSent: "in_prompt" });
    expect(outcome.calls.map((call) => call.status)).toEqual(["failed", "succeeded"]);
    expect(fake.requests[0]?.jsonSchema).not.toBeNull();
    expect(fake.requests[1]?.jsonSchema).toBeNull();
    expect(fake.requests[1]?.system).toContain("# Output format");
  });

  it("fails when a request is rejected even with the schema in the prompt", async () => {
    const rejected = () => new AiProviderError("bad_request", "bad");
    const outcome = await run([rejected(), rejected()]).result;
    expect(outcome.ok).toBe(false);
    expect(outcome.calls).toHaveLength(2);
  });

  it("keeps the output limit within the model's own limit", async () => {
    const { fake, result } = run([sample], { ...enforcing, maxOutputTokens: 8000 });
    await result;
    expect(fake.requests[0]?.maxOutputTokens).toBe(8000);
  });

  it("stops without retrying when the reply is cut off", async () => {
    const outcome = await run([{ text: "{", ending: "truncated" }]).result;
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toBe("The quiz is too long for one reply from this model.");
    expect(outcome.calls).toHaveLength(1);
  });

  it("stops when the model refuses", async () => {
    const outcome = await run([{ text: "", ending: "refused" }]).result;
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toBe("The AI declined to process these files.");
    expect(outcome.calls[0]).toMatchObject({ status: "failed", error: "refused" });
  });

  it("waits and tries again when the service is busy", async () => {
    const waits: number[] = [];
    const { result } = run(
      [new AiProviderError("rate_limited", "busy", 7), new AiProviderError("unavailable", "down"), sample],
      enforcing,
      async (ms) => {
        waits.push(ms);
      },
    );
    const outcome = await result;
    expect(outcome.ok).toBe(true);
    expect(waits).toEqual([7000, 8000]);
    expect(outcome.calls.map((call) => call.status)).toEqual(["failed", "failed", "succeeded"]);
    expect(outcome.calls[0]?.error).toBe("rate_limited: busy");
  });

  it("gives up after the transport retries", async () => {
    const busy = () => new AiProviderError("unavailable", "down");
    const outcome = await run([busy(), busy(), busy()]).result;
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.calls).toHaveLength(3);
    expect(outcome.reason).toBe("The AI service isn't available right now. Try again later.");
  });

  it("does not retry errors that won't go away", async () => {
    const outcome = await run([new AiProviderError("not_allowed", "no credit")]).result;
    expect(outcome.ok).toBe(false);
    expect(outcome.calls).toHaveLength(1);
  });

  it("fails before calling when the model doesn't exist", async () => {
    const provider: AiProvider = {
      name: "fake",
      listModels: async () => [],
      capabilities: async () => {
        throw new AiProviderError("unknown_model", "no such model");
      },
      complete: async () => {
        throw new Error("should not be called");
      },
    };
    const outcome = await extractQuiz(
      { provider, maxOutputTokens: 16000 },
      { model: "nope", files: [file], maxQuestions: 75 },
    );
    expect(outcome).toMatchObject({ ok: false, reason: "That model isn't available.", calls: [] });
  });

  it("uses a prompt given instead of the built-in one", async () => {
    const builtIn = builtInPrompt("quiz-extraction");
    const prompt = { ...builtIn, text: `${builtIn.text}\nBe brief.`, version: "custom@1" };
    const fake = fakeProvider([sample]);
    const outcome = await extractQuiz(
      { provider: fake.provider, maxOutputTokens: 16000 },
      { model: "test/model", files: [file], maxQuestions: 75, prompt },
    );
    expect(outcome.calls[0]?.promptVersion).toBe("custom@1");
    expect(fake.requests[0]?.system).toContain("Be brief.");
  });
});

describe("recordCallsIn", () => {
  const { db, pool } = createDatabase(process.env.DATABASE_URL ?? "");

  beforeAll(async () => {
    await runMigrations(process.env.DATABASE_URL ?? "");
    await db.delete(aiCalls);
  });

  afterAll(async () => {
    await db.delete(aiCalls);
    await pool.end();
  });

  it("saves every attempt in the AI call log", async () => {
    const fake = fakeProvider([withoutDuration, sample]);
    const outcome = await extractQuiz(
      {
        provider: fake.provider,
        maxOutputTokens: 16000,
        recordCall: recordCallsIn(db, { origin: "comparison", kind: "extraction", accountId: null }),
      },
      { model: "test/model", files: [file], maxQuestions: 75 },
    );
    const runId = outcome.calls[0]?.runId ?? "";
    const rows = await db.select().from(aiCalls).where(eq(aiCalls.runId, runId)).orderBy(aiCalls.attempt);
    expect(rows.map((row) => [row.attempt, row.status])).toEqual([
      [1, "invalid"],
      [2, "succeeded"],
    ]);
    expect(rows[0]).toMatchObject({
      origin: "comparison",
      provider: "fake",
      model: "test/model",
      inputTokens: 1000,
      outputTokens: 500,
      costUsd: 0.01,
      accountId: null,
      quizId: null,
    });
    expect(rows[0]?.problems).toContain("An ok result needs a duration");
    expect(rows[1]?.response).toEqual(JSON.parse(sample));
  });
});
