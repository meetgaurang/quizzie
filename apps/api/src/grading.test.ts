import { readFileSync } from "node:fs";
import { join } from "node:path";
import { and, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { createLocalJWKSet } from "jose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type AiProvider, AiProviderError, type AiRequest } from "./ai/provider.ts";
import { buildApp } from "./app.ts";
import { DEV_IDENTITIES, type DevIdentity } from "./auth/dev-identities.ts";
import { createDevIssuer, type DevIssuer, generateSigningKey } from "./auth/dev-issuer.ts";
import { createTokenVerifier } from "./auth/verify.ts";
import { createDatabase } from "./db/client.ts";
import { runMigrations } from "./db/migrate.ts";
import { accounts, aiCalls, appSettings, attemptAnswers, attempts } from "./db/schema.ts";
import { NOT_SET_UP } from "./grading.ts";

const databaseUrl = process.env.DATABASE_URL ?? "";
const auth = { issuer: "http://test.local/dev/auth", audience: "authenticated" };
const { db, pool } = createDatabase(databaseUrl);
const [alex] = DEV_IDENTITIES;
if (!alex) throw new Error("Expected a test identity");
const parent: DevIdentity = alex;

type Reply = string | AiProviderError;
let replies: ((ids: string[]) => Reply)[] = [];
let requests: AiRequest[] = [];
let issuer: DevIssuer;
let app: FastifyInstance;

const sentIds = (request: AiRequest) =>
  [...(request.messages[0]?.text ?? "").matchAll(/<item number="\d+" of="\d+" questionId="([^"]+)">/g)].map(
    (match) => match[1] ?? "",
  );

const provider: AiProvider = {
  name: "fake",
  listModels: async () => [],
  capabilities: async () => ({ readsPdf: true, readsImages: true, enforcesJsonSchema: true, maxOutputTokens: null }),
  complete: async (request) => {
    requests.push(request);
    const next = replies.shift();
    const reply = next ? next(sentIds(request)) : new AiProviderError("unexpected", "No reply set");
    if (reply instanceof AiProviderError) throw reply;
    return {
      text: reply,
      ending: "complete",
      usage: { inputTokens: 900, cachedInputTokens: 0, outputTokens: 300, costUsd: 0.002 },
    };
  },
};

function call(method: "GET" | "POST" | "PUT", url: string, payload?: object, token?: string) {
  return app.inject({
    method,
    url,
    ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}),
    ...(payload ? { payload } : {}),
  });
}

function sample(name: string): Record<string, unknown> {
  const path = join(import.meta.dirname, "..", "..", "..", "packages", "contract", "samples", `${name}.json`);
  return JSON.parse(readFileSync(path, "utf8"));
}

type Question = { id: string; type: string; points: number };
type Row = { questionId: string; outcome: { kind: string; pointsAwarded?: number }; marking: Record<string, unknown> };

async function submitted(settings: Record<string, string>, gradingModel: string | null = "fake/grader") {
  await db.insert(appSettings).values({ id: 1, gradingModel });
  const token = (await issuer.issueToken(parent)).accessToken;
  const api = (method: "GET" | "POST" | "PUT", url: string, payload?: object) => call(method, url, payload, token);
  await api("GET", "/me");
  await db.update(accounts).set({ isAppOwner: true }).where(eq(accounts.authUserId, parent.userId));
  const profiles = (await api("POST", "/profiles", { name: "Leo", birthYear: 2013 })).json().account.profiles;
  const leo = profiles.find((p: { name: string }) => p.name === "Leo").profileId as string;
  const link = (await api("GET", `/profiles/${leo}/device-link`)).json().token;
  const device = (await call("POST", "/child/devices", { token: link })).json().deviceToken as string;
  const imported = (await api("POST", "/quizzes/import", sample("photosynthesis"))).json().quiz;
  await api("POST", `/quizzes/${imported.quizId}/publish`);
  await api("PUT", `/quizzes/${imported.quizId}/children/${leo}`);
  const current = (await api("GET", `/quizzes/${imported.quizId}`)).json().quiz;
  const quiz = (await api("PUT", `/quizzes/${imported.quizId}/settings`, { ...current.settings, ...settings })).json()
    .quiz;
  const byType = (type: string): Question => quiz.questions.find((q: Question) => q.type === type);
  const short = byType("short_answer");
  const blanks = byType("fill_in_blanks");
  const written = byType("descriptive");
  const answers = quiz.questions.map((q: Question) => {
    if (q.id === short.id) return { questionId: q.id, answer: { type: "short_answer", text: "chlorofyll" } };
    if (q.id === blanks.id) {
      const typed = [
        { id: "b1", text: "Carbon dioxide" },
        { id: "b2", text: "O2" },
      ];
      return { questionId: q.id, answer: { type: "fill_in_blanks", blanks: typed } };
    }
    if (q.id === written.id) {
      return { questionId: q.id, answer: { type: "descriptive", kind: "text", text: "Plants use sunlight" } };
    }
    return { questionId: q.id, answer: null };
  });
  const base = `/child/quizzes/${quiz.quizId}`;
  await call("POST", `${base}/attempt`, undefined, device);
  const response = (await call("POST", `${base}/attempt/submit`, { answers }, device)).json();
  await app.grading.idle();
  const results = async () => (await api("GET", `/quizzes/${quiz.quizId}/children/${leo}/attempts`)).json().attempts;
  const [attempt] = await results();
  const row = (id: string): Row => attempt.questions.find((r: Row) => r.questionId === id);
  const markUrl = (id: string) => `/quizzes/${quiz.quizId}/attempts/${attempt.attemptId}/questions/${id}/mark`;
  const childView = async () => (await call("GET", base, undefined, device)).json();
  return { api, response, attempt, row, short, blanks, written, markUrl, results, childView };
}

const shortResult = (id: string, isCorrect = true) => ({
  questionId: id,
  kind: "short_answer",
  isCorrect,
  reasoning: "Chlorophyll, misspelt.",
});
const blanksResult = (id: string) => ({
  questionId: id,
  kind: "fill_in_blanks",
  parts: [{ id: "b2", isCorrect: true, reasoning: "O2 is oxygen." }],
});
const writtenResult = (id: string, review: { needsReview: boolean; reviewReason: string | null } | null = null) => ({
  questionId: id,
  kind: "descriptive",
  transcription: null,
  criteria: [
    { criterion: "Light energy", pointsAwarded: 1, feedback: "Mentions sunlight." },
    { criterion: "Inputs and product", pointsAwarded: 0.5, feedback: "Doesn't name the inputs." },
  ],
  overallFeedback: "A good start.",
  needsReview: false,
  reviewReason: null,
  ...review,
});
const replyWith = (results: object[]) => JSON.stringify({ contractVersion: "1", results });

beforeAll(async () => {
  await runMigrations(databaseUrl);
  issuer = await createDevIssuer(await generateSigningKey(), auth);
  app = buildApp({
    db,
    verifyToken: createTokenVerifier(createLocalJWKSet(issuer.jwks()), auth),
    devIssuer: issuer,
    authConfig: { mode: "development" },
    deviceLinkSecret: "test-device-link-secret-0123456789abcdef",
    logLevel: "silent",
    ai: { provider, maxOutputTokens: 16000 },
  });
  await app.ready();
});

beforeEach(async () => {
  await db.delete(accounts);
  await db.delete(appSettings);
  replies = [];
  requests = [];
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

describe("AI marking", () => {
  it("marks every waiting answer in one call and gives the child the score", async () => {
    replies = [
      (ids) => replyWith(ids.map((id, index) => [shortResult, blanksResult, writtenResult][index]?.(id) ?? {})),
    ];
    const { response, attempt, row, short, blanks, written, childView } = await submitted({
      shortAnswerEvaluation: "accepted_answers_then_ai",
      descriptiveEvaluation: "ai_auto",
    });

    expect(response.attempt.marks).toMatchObject({ score: null, awaitingMarking: true, aiMarking: true });
    expect(requests).toHaveLength(1);
    const sent = requests[0];
    expect(sentIds(sent as AiRequest)).toEqual([short.id, blanks.id, written.id]);
    const message = sent?.messages[0]?.text ?? "";
    expect(message).toContain('"label": "Year 7"');
    expect(message).toContain('"O2"');
    expect(message).not.toContain('"Carbon dioxide"');
    expect(message).not.toContain("Leo");

    expect(attempt).toMatchObject({ toMark: 0, marks: { awaitingMarking: false, aiMarking: false } });
    expect(row(short.id)).toMatchObject({
      outcome: { kind: "result" },
      marking: {
        by: "ai",
        mark: { kind: "right_or_wrong", right: true },
        ai: { comments: [{ label: null, text: "Chlorophyll, misspelt." }], waitingBecause: null },
      },
    });
    expect(row(blanks.id).marking).toMatchObject({ by: "ai", mark: { kind: "parts", rightPartIds: ["b2"] } });
    expect(row(written.id)).toMatchObject({
      outcome: { kind: "points", pointsAwarded: 1.5 },
      marking: {
        by: "ai",
        ai: {
          comments: [
            { label: "Light energy", text: "Mentions sunlight." },
            { label: "Inputs and product", text: "Doesn't name the inputs." },
            { label: "Overall", text: "A good start." },
          ],
        },
      },
    });
    expect((await childView()).attempt.marks).toEqual(attempt.marks);

    const [logged] = await db.select().from(aiCalls).where(eq(aiCalls.kind, "grading"));
    expect(logged).toMatchObject({ origin: "submission", kind: "grading", model: "fake/grader", status: "succeeded" });
  });

  it("lets the parent change an AI mark", async () => {
    replies = [
      (ids) => replyWith(ids.map((id, index) => [shortResult, blanksResult, writtenResult][index]?.(id) ?? {})),
    ];
    const { api, attempt, row, short, markUrl } = await submitted({
      shortAnswerEvaluation: "accepted_answers_then_ai",
      descriptiveEvaluation: "ai_auto",
    });
    const changed = (await api("PUT", markUrl(short.id), { kind: "right_or_wrong", right: false })).json().attempts[0];
    expect(changed.marks.score).toBe(attempt.marks.score - short.points);
    expect(changed.questions.find((r: Row) => r.questionId === short.id).marking).toMatchObject({
      by: "you",
      mark: { kind: "right_or_wrong", right: false },
      ai: { mark: { kind: "right_or_wrong", right: true } },
    });
    expect(row(short.id).marking.by).toBe("ai");
  });

  it("leaves AI suggestions and flagged answers for the parent to confirm", async () => {
    replies = [
      (ids) => replyWith(ids.map((id) => writtenResult(id))),
      (ids) =>
        replyWith(ids.map((id) => writtenResult(id, { needsReview: true, reviewReason: "The answer is very short." }))),
    ];
    const suggested = await submitted({
      shortAnswerEvaluation: "accepted_answers_only",
      descriptiveEvaluation: "ai_suggest",
    });
    expect(suggested.attempt).toMatchObject({ toMark: 1, marks: { score: null, awaitingMarking: true } });
    expect(suggested.row(suggested.written.id).marking).toMatchObject({
      by: "you",
      mark: null,
      ai: {
        mark: { kind: "rubric", criterionPoints: [1, 0.5] },
        waitingBecause: expect.stringContaining("confirm"),
      },
    });
    const confirmed = (
      await suggested.api("PUT", suggested.markUrl(suggested.written.id), { kind: "rubric", criterionPoints: [1, 0.5] })
    ).json().attempts[0];
    expect(confirmed).toMatchObject({ toMark: 0, marks: { awaitingMarking: false } });

    await db.delete(accounts);
    await db.delete(appSettings);
    const flagged = await submitted({
      shortAnswerEvaluation: "accepted_answers_only",
      descriptiveEvaluation: "ai_auto",
    });
    expect(flagged.row(flagged.written.id).marking).toMatchObject({
      by: "you",
      ai: { waitingBecause: "The answer is very short." },
    });
  });

  it("asks again for answers whose mark broke the rules, then hands what's still wrong to the parent", async () => {
    replies = [
      (ids) => replyWith([shortResult(ids[0] ?? ""), { ...writtenResult(ids[2] ?? ""), criteria: [] }]),
      (ids) => {
        expect(ids).toHaveLength(2);
        return replyWith([
          blanksResult(ids[0] ?? ""),
          {
            ...writtenResult(ids[1] ?? ""),
            criteria: [{ criterion: "Light energy", pointsAwarded: 5, feedback: "Too many points." }],
          },
        ]);
      },
    ];
    const { attempt, row, short, blanks, written } = await submitted({
      shortAnswerEvaluation: "accepted_answers_then_ai",
      descriptiveEvaluation: "ai_auto",
    });
    expect(requests).toHaveLength(2);
    expect(row(short.id).marking.by).toBe("ai");
    expect(row(blanks.id).marking.by).toBe("ai");
    expect(row(written.id).marking).toMatchObject({
      by: "you",
      ai: {
        mark: null,
        waitingBecause: "AI couldn't mark this. The AI's mark didn't follow the rules, even when asked again.",
      },
    });
    expect(attempt).toMatchObject({ toMark: 1, marks: { aiMarking: false, awaitingMarking: true } });
    const logged = await db.select().from(aiCalls).where(eq(aiCalls.kind, "grading"));
    expect(logged.map((logRow) => logRow.status).sort()).toEqual(["invalid", "invalid"]);
  });

  it("hands everything to the parent when the AI service fails or no model is chosen", async () => {
    replies = [() => new AiProviderError("not_allowed", "No credit")];
    const failed = await submitted({
      shortAnswerEvaluation: "accepted_answers_then_ai",
      descriptiveEvaluation: "ai_auto",
    });
    expect(failed.attempt).toMatchObject({ toMark: 3, marks: { aiMarking: false } });
    expect(failed.row(failed.short.id).marking).toMatchObject({
      by: "you",
      ai: { waitingBecause: expect.stringContaining("Check the API key") },
    });

    await db.delete(accounts);
    await db.delete(appSettings);
    requests = [];
    const notSetUp = await submitted(
      { shortAnswerEvaluation: "accepted_answers_then_ai", descriptiveEvaluation: "ai_auto" },
      null,
    );
    expect(requests).toHaveLength(0);
    expect(notSetUp.row(notSetUp.written.id).marking).toMatchObject({ by: "you", ai: { waitingBecause: NOT_SET_UP } });
  });

  it("carries on marking attempts left waiting when the server stopped", async () => {
    replies = [() => new AiProviderError("not_allowed", "No credit")];
    const { attempt, results } = await submitted({
      shortAnswerEvaluation: "accepted_answers_only",
      descriptiveEvaluation: "ai_auto",
    });
    await db
      .update(attemptAnswers)
      .set({ gradedBy: "ai", aiGrade: null })
      .where(and(eq(attemptAnswers.attemptId, attempt.attemptId), eq(attemptAnswers.gradingStatus, "pending")));
    await db.update(attempts).set({ aiMarking: true }).where(eq(attempts.id, attempt.attemptId));

    replies = [(ids) => replyWith(ids.map((id) => writtenResult(id)))];
    expect(await app.grading.resumeWaiting()).toBe(1);
    await app.grading.idle();
    expect((await results())[0]).toMatchObject({ toMark: 0, marks: { awaitingMarking: false, aiMarking: false } });
  });
});
