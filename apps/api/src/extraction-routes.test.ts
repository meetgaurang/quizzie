import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { createLocalJWKSet } from "jose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type AiProvider, AiProviderError } from "./ai/provider.ts";
import { buildApp } from "./app.ts";
import { DEV_IDENTITIES, type DevIdentity } from "./auth/dev-identities.ts";
import { createDevIssuer, type DevIssuer, generateSigningKey } from "./auth/dev-issuer.ts";
import { createTokenVerifier } from "./auth/verify.ts";
import { createDatabase } from "./db/client.ts";
import { runMigrations } from "./db/migrate.ts";
import { accounts, aiCalls, appSettings, extractionJobs } from "./db/schema.ts";
import { failInterruptedJobs } from "./extraction-jobs.ts";
import { withoutPictures } from "./quizzes.ts";
import { PNG, pdfWithPages } from "./test-files.ts";

const databaseUrl = process.env.DATABASE_URL ?? "";
const auth = { issuer: "http://test.local/dev/auth", audience: "authenticated" };
const { db, pool } = createDatabase(databaseUrl);

const [alex, sam] = DEV_IDENTITIES;
if (!alex || !sam) throw new Error("Expected test identities");

const sample = readFileSync(
  join(import.meta.dirname, "..", "..", "..", "packages", "contract", "samples", "photosynthesis.json"),
  "utf8",
);

let issuer: DevIssuer;
let replies: (string | AiProviderError)[] = [];
let requestedModels: string[] = [];

const provider: AiProvider = {
  name: "fake",
  listModels: async () => [
    {
      id: "fake/model",
      name: "Fake: Model",
      readsPdf: true,
      readsImages: true,
      enforcesJsonSchema: true,
      maxOutputTokens: null,
      inputUsdPerMillion: 1,
      outputUsdPerMillion: 5,
    },
  ],
  capabilities: async (model) => {
    if (!model.startsWith("fake/")) throw new AiProviderError("unknown_model", `No ${model}`);
    return { readsPdf: true, readsImages: true, enforcesJsonSchema: true, maxOutputTokens: null };
  },
  complete: async (request) => {
    requestedModels.push(request.model);
    const reply = replies.shift() ?? sample;
    if (reply instanceof AiProviderError) throw reply;
    return {
      text: reply,
      ending: "complete",
      usage: { inputTokens: 100, cachedInputTokens: 0, outputTokens: 50, costUsd: 0.001 },
    };
  },
};

async function signedIn(identity: DevIdentity, withAi = true) {
  const app = buildApp({
    db,
    verifyToken: createTokenVerifier(createLocalJWKSet(issuer.jwks()), auth),
    devIssuer: issuer,
    authConfig: { mode: "development" },
    deviceLinkSecret: "test-device-link-secret-0123456789abcdef",
    logLevel: "silent",
    ai: withAi ? { provider, maxOutputTokens: 16000 } : null,
  });
  await app.ready();
  const headers = { authorization: `Bearer ${(await issuer.issueToken(identity)).accessToken}` };
  const send = (method: "GET" | "PUT" | "POST", url: string, payload?: object | FormData) =>
    app.inject({ method, url, headers, ...(payload ? { payload } : {}) });
  await send("GET", "/me");
  if (identity.seed?.isAppOwner) {
    await db.update(accounts).set({ isAppOwner: true }).where(eq(accounts.authUserId, identity.userId));
  }
  return { app, send };
}

function upload(files: { name: string; data: Buffer }[], model?: string): FormData {
  const form = new FormData();
  if (model) form.append("model", model);
  for (const file of files) form.append("files", new Blob([new Uint8Array(file.data)]), file.name);
  return form;
}

beforeAll(async () => {
  await runMigrations(databaseUrl);
  issuer = await createDevIssuer(await generateSigningKey(), auth);
});

beforeEach(async () => {
  await db.delete(aiCalls);
  await db.delete(accounts);
  await db.delete(appSettings);
  replies = [];
  requestedModels = [];
});

afterAll(async () => {
  await pool.end();
});

describe("making quizzes from files", () => {
  it("lets the app owner choose models and set the default", async () => {
    const owner = await signedIn(alex);
    expect((await owner.send("GET", "/quiz-making")).json()).toEqual({
      available: true,
      defaultModel: null,
      canChooseModel: true,
    });
    expect((await owner.send("GET", "/ai/models")).json().models[0]).toMatchObject({
      id: "fake/model",
      inputUsdPerMillion: 1,
    });

    const unknown = await owner.send("PUT", "/app-settings", { extractionModel: "other/model", gradingModel: null });
    expect(unknown.statusCode).toBe(400);
    expect(unknown.json().message).toBe("There's no model called other/model");

    const badGrader = await owner.send("PUT", "/app-settings", { extractionModel: null, gradingModel: "other/grader" });
    expect(badGrader.json().message).toBe("There's no model called other/grader");

    const saved = await owner.send("PUT", "/app-settings", {
      extractionModel: "fake/model",
      gradingModel: "fake/model",
    });
    expect(saved.json()).toEqual({ settings: { extractionModel: "fake/model", gradingModel: "fake/model" } });
    expect((await owner.send("GET", "/app-settings")).json().settings.extractionModel).toBe("fake/model");
  });

  it("keeps model choice and app settings to the app owner", async () => {
    const parent = await signedIn(sam);
    expect((await parent.send("GET", "/quiz-making")).json()).toEqual({
      available: false,
      defaultModel: null,
      canChooseModel: false,
    });
    expect((await parent.send("GET", "/ai/models")).statusCode).toBe(403);
    expect(
      (await parent.send("PUT", "/app-settings", { extractionModel: "fake/model", gradingModel: null })).statusCode,
    ).toBe(403);
    const noModel = await parent.send("POST", "/extraction-jobs", upload([{ name: "page.png", data: PNG }]));
    expect(noModel.statusCode).toBe(409);
  });

  it("turns an upload into a draft quiz in the background", async () => {
    const owner = await signedIn(alex);
    const started = await owner.send(
      "POST",
      "/extraction-jobs",
      upload([{ name: "worksheet.pdf", data: pdfWithPages(4) }], "fake/model"),
    );
    expect(started.statusCode).toBe(202);
    const { job } = started.json();
    expect(job).toMatchObject({
      status: "queued",
      model: "fake/model",
      files: [{ filename: "worksheet.pdf", kind: "pdf", pages: 4 }],
      quizId: null,
    });

    await owner.app.jobs?.idle();
    const finished = (await owner.send("GET", `/extraction-jobs/${job.jobId}`)).json().job;
    expect(finished).toMatchObject({ status: "succeeded", reason: null });
    expect(finished.finishedAt).not.toBeNull();

    const quiz = (await owner.send("GET", `/quizzes/${finished.quizId}`)).json().quiz;
    expect(quiz).toMatchObject({ status: "draft", title: JSON.parse(sample).title, extractionNotes: [] });
    expect(quiz.questions).toHaveLength(6);
    expect(quiz.madeBy).toEqual({
      provider: "fake",
      model: "fake/model",
      promptVersion: expect.stringMatching(/^quiz-extraction@/),
    });
    const listed = (await owner.send("GET", "/quizzes")).json().quizzes;
    expect(listed).toEqual([expect.objectContaining({ quizId: finished.quizId, madeBy: quiz.madeBy })]);

    const calls = await db.select().from(aiCalls).where(eq(aiCalls.quizId, finished.quizId));
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ origin: "upload", status: "succeeded", costUsd: 0.001 });
  });

  it("uses the default model for parents, whatever they send", async () => {
    await (await signedIn(alex)).send("PUT", "/app-settings", { extractionModel: "fake/default", gradingModel: null });
    const parent = await signedIn(sam);
    expect((await parent.send("GET", "/quiz-making")).json().available).toBe(true);
    const started = await parent.send("POST", "/extraction-jobs", upload([{ name: "p.png", data: PNG }], "fake/other"));
    expect(started.json().job.model).toBe("fake/default");
    await parent.app.jobs?.idle();
    expect(requestedModels).toEqual(["fake/default"]);
  });

  it("records the reason when the AI can't make a quiz", async () => {
    replies = ["not json", "still not json"];
    const owner = await signedIn(alex);
    const { job } = (
      await owner.send("POST", "/extraction-jobs", upload([{ name: "p.png", data: PNG }], "fake/model"))
    ).json();
    await owner.app.jobs?.idle();
    const finished = (await owner.send("GET", `/extraction-jobs/${job.jobId}`)).json().job;
    expect(finished).toMatchObject({
      status: "failed",
      quizId: null,
      reason: "The AI's reply didn't follow the quiz format, even after being asked to fix it.",
    });
    expect(finished.problems[0]).toMatch(/^The reply is not valid JSON/);
    const calls = await db.select().from(aiCalls);
    expect(calls.map((call) => call.status)).toEqual(["invalid", "invalid"]);
  });

  it("refuses files it can't use before calling the AI", async () => {
    const owner = await signedIn(alex);
    const bad = await owner.send(
      "POST",
      "/extraction-jobs",
      upload([{ name: "notes.txt", data: Buffer.from("hello") }], "fake/model"),
    );
    expect(bad.statusCode).toBe(400);
    expect(bad.json().problems).toEqual(["notes.txt isn't a PDF, PNG, JPEG, WebP or GIF file."]);

    const none = await owner.send("POST", "/extraction-jobs", upload([], "fake/model"));
    expect(none.json().problems).toEqual(["Choose at least one PDF or image."]);

    const unknown = await owner.send("POST", "/extraction-jobs", upload([{ name: "p.png", data: PNG }], "x/y"));
    expect(unknown.statusCode).toBe(400);
    expect(requestedModels).toEqual([]);
  });

  it("says so when AI isn't set up", async () => {
    const owner = await signedIn(alex, false);
    expect((await owner.send("GET", "/quiz-making")).json().available).toBe(false);
    expect((await owner.send("POST", "/extraction-jobs", upload([{ name: "p.png", data: PNG }]))).statusCode).toBe(503);
  });

  it("keeps each account's uploads private", async () => {
    const owner = await signedIn(alex);
    const { job } = (
      await owner.send("POST", "/extraction-jobs", upload([{ name: "p.png", data: PNG }], "fake/model"))
    ).json();
    await owner.app.jobs?.idle();
    expect((await (await signedIn(sam)).send("GET", `/extraction-jobs/${job.jobId}`)).statusCode).toBe(404);
  });

  it("fails uploads that were unfinished when the server stopped", async () => {
    const owner = await signedIn(alex);
    const [account] = await db.select().from(accounts).where(eq(accounts.authUserId, alex.userId));
    if (!account) throw new Error("Expected an account");
    const [job] = await db
      .insert(extractionJobs)
      .values({ accountId: account.id, model: "fake/model", files: [], status: "running" })
      .returning();
    expect(await failInterruptedJobs(db)).toBe(1);
    const view = (await owner.send("GET", `/extraction-jobs/${job?.id}`)).json().job;
    expect(view).toMatchObject({
      status: "failed",
      reason: "The server restarted before the quiz was made. Try again.",
    });
  });
});

describe("withoutPictures", () => {
  it("leaves out questions with pictures and says which", () => {
    const response = JSON.parse(sample);
    const box = { x: 0.1, y: 0.1, width: 0.5, height: 0.3 };
    response.questions[1].image = { sourceId: "s1", page: 1, box, description: "A leaf" };
    const { response: kept, notes } = withoutPictures(response);
    expect(kept.questions).toHaveLength(5);
    expect(kept.questions.map((q: { id: string }) => q.id)).not.toContain(response.questions[1].id);
    expect(notes).toEqual([
      expect.stringMatching(
        /^Question 2.* has a picture, so it was left out\. Pictures in quizzes come in a later step\.$/,
      ),
    ]);
  });

  it("changes nothing when there are no pictures", () => {
    const response = JSON.parse(sample);
    expect(withoutPictures(response)).toEqual({ response, notes: [] });
  });
});
