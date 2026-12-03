import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createLocalJWKSet } from "jose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app.ts";
import { DEV_IDENTITIES, type DevIdentity } from "./auth/dev-identities.ts";
import { createDevIssuer, type DevIssuer, generateSigningKey } from "./auth/dev-issuer.ts";
import { createTokenVerifier } from "./auth/verify.ts";
import { createDatabase } from "./db/client.ts";
import { runMigrations } from "./db/migrate.ts";
import { accounts, appSettings } from "./db/schema.ts";

const databaseUrl = process.env.DATABASE_URL ?? "";
const auth = { issuer: "http://test.local/dev/auth", audience: "authenticated" };
const { db, pool } = createDatabase(databaseUrl);

const [alex, sam] = DEV_IDENTITIES;
if (!alex || !sam) throw new Error("Expected test identities");

function sample(name: string): Record<string, unknown> {
  const path = join(import.meta.dirname, "..", "..", "..", "packages", "contract", "samples", `${name}.json`);
  return JSON.parse(readFileSync(path, "utf8"));
}

let issuer: DevIssuer;

async function signedIn(identity: DevIdentity) {
  const app = buildApp({
    db,
    verifyToken: createTokenVerifier(createLocalJWKSet(issuer.jwks()), auth),
    devIssuer: issuer,
    authConfig: { mode: "development" },
    logLevel: "silent",
  });
  await app.ready();
  const headers = { authorization: `Bearer ${(await issuer.issueToken(identity)).accessToken}` };
  return (method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: object) =>
    app.inject({ method, url, headers, ...(payload ? { payload } : {}) });
}

async function importSample(api: Awaited<ReturnType<typeof signedIn>>, name: string) {
  const response = await api("POST", "/quizzes/import", sample(name));
  expect(response.statusCode).toBe(201);
  return response.json().quiz;
}

beforeAll(async () => {
  await runMigrations(databaseUrl);
  issuer = await createDevIssuer(await generateSigningKey(), auth);
});

beforeEach(async () => {
  await db.delete(accounts);
  await db.delete(appSettings);
});

afterAll(async () => {
  await pool.end();
});

describe("importing a quiz", () => {
  it("saves a draft with default evaluation and points", async () => {
    const api = await signedIn(alex);
    const quiz = await importSample(api, "water-cycle");
    expect(quiz).toMatchObject({
      status: "draft",
      quizVersion: 1,
      title: "The water cycle",
      owner: { kind: "account" },
    });
    expect(quiz.sources).toEqual([expect.objectContaining({ sourceId: "s1", contentKind: "questions" })]);

    const byId = Object.fromEntries(quiz.questions.map((q: { id: string }) => [q.id, q]));
    expect(byId.q1).toMatchObject({
      evaluation: "automatic",
      points: 1,
      fromAiQuestionId: "q1",
      editedAfterDraft: false,
    });
    expect(byId.q5).toMatchObject({ evaluation: "accepted_answers_then_ai", answerBasis: "none" });
    expect(byId.q6).toMatchObject({ evaluation: "ai_auto", points: 6 });
    expect(byId.q7).toMatchObject({ answerBasis: "none", points: null, rubric: null });
  });

  it("uses the account's default for written questions", async () => {
    const api = await signedIn(alex);
    const settings = {
      resultVisibility: "score_only",
      descriptiveEvaluationDefault: "manual",
      allowAnswerUpload: false,
    };
    await api("PUT", "/me/settings", settings);
    const quiz = await importSample(api, "photosynthesis");
    const written = quiz.questions.find((q: { type: string }) => q.type === "descriptive");
    expect(written.evaluation).toBe("manual");
  });

  it("lists every contract problem", async () => {
    const broken = sample("photosynthesis") as { questions: Record<string, unknown>[] };
    Object.assign(broken.questions[0] ?? {}, { correctOptionId: "z" });
    const response = await (await signedIn(alex))("POST", "/quizzes/import", broken);
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: "invalid_quiz" });
    expect(response.json().problems).toContain("Question q1: correctOptionId z is not an option");
  });

  it("refuses images until uploads exist", async () => {
    const withImage = sample("photosynthesis") as { questions: Record<string, unknown>[] };
    Object.assign(withImage.questions[0] ?? {}, {
      image: { sourceId: "s1", page: 1, box: { x: 0.1, y: 0.1, width: 0.5, height: 0.3 }, description: "A leaf" },
    });
    const response = await (await signedIn(alex))("POST", "/quizzes/import", withImage);
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe("cannot_import");
    expect(response.json().problems[0]).toBe("Question 1 has images (image)");
  });

  it("keeps to the app's question limit", async () => {
    await db.insert(appSettings).values({ id: 1, maxQuestionsPerQuiz: 2 });
    const response = await (await signedIn(alex))("POST", "/quizzes/import", sample("photosynthesis"));
    expect(response.statusCode).toBe(400);
    expect(response.json().problems).toContain("There are 6 questions; the limit is 2");
  });
});

describe("a parent's quizzes", () => {
  it("lists them with how many questions still need answers", async () => {
    const api = await signedIn(alex);
    await importSample(api, "water-cycle");
    const { quizzes } = (await api("GET", "/quizzes")).json();
    expect(quizzes).toEqual([
      expect.objectContaining({ title: "The water cycle", questionCount: 6, unansweredCount: 2, status: "draft" }),
    ]);
  });

  it("keeps another account's quiz out of reach", async () => {
    const quiz = await importSample(await signedIn(alex), "photosynthesis");
    const samApi = await signedIn(sam);
    expect((await samApi("GET", "/quizzes")).json().quizzes).toEqual([]);
    for (const [method, url, payload] of [
      ["GET", `/quizzes/${quiz.quizId}`],
      ["GET", `/quizzes/${quiz.quizId}/preview`],
      ["PUT", `/quizzes/${quiz.quizId}/details`, { title: "Mine now", level: null }],
      ["POST", `/quizzes/${quiz.quizId}/publish`],
      ["DELETE", `/quizzes/${quiz.quizId}`],
    ] as const) {
      expect((await samApi(method, url, payload)).statusCode).toBe(404);
    }
    expect((await samApi("GET", "/quizzes/not-a-uuid")).statusCode).toBe(404);
  });

  it("shows the child preview without answers", async () => {
    const api = await signedIn(alex);
    const quiz = await importSample(api, "shapes-and-fractions");
    const preview = await api("GET", `/quizzes/${quiz.quizId}/preview`);
    expect(preview.statusCode).toBe(200);
    expect(preview.json().questions).toHaveLength(quiz.questions.length);
    for (const key of [
      "correctOptionId",
      "correctOptionIds",
      "acceptedAnswers",
      "rubric",
      "evaluation",
      "sourceRefs",
    ]) {
      expect(preview.body).not.toContain(`"${key}"`);
    }
  });
});

describe("editing a quiz", () => {
  it("changes a question's evaluation and points, and counts the version", async () => {
    const api = await signedIn(alex);
    const quiz = await importSample(api, "water-cycle");
    const response = await api("PUT", `/quizzes/${quiz.quizId}/questions/q5/grading`, {
      evaluation: "accepted_answers_only",
      points: 2.5,
    });
    expect(response.statusCode).toBe(200);
    const updated = response.json().quiz;
    expect(updated.quizVersion).toBe(2);
    expect(updated.questions.find((q: { id: string }) => q.id === "q5")).toMatchObject({
      evaluation: "accepted_answers_only",
      points: 2.5,
    });
  });

  it("refuses an evaluation the type doesn't allow, and points on a written question", async () => {
    const api = await signedIn(alex);
    const quiz = await importSample(api, "water-cycle");
    const url = (questionId: string) => `/quizzes/${quiz.quizId}/questions/${questionId}/grading`;
    expect((await api("PUT", url("q1"), { evaluation: "ai_auto", points: 1 })).statusCode).toBe(400);
    expect((await api("PUT", url("q6"), { evaluation: "manual", points: 3 })).json().error).toBe("points_from_rubric");
    expect((await api("PUT", url("q6"), { evaluation: "manual", points: null })).statusCode).toBe(200);
    expect((await api("PUT", url("q99"), { evaluation: "automatic", points: 1 })).statusCode).toBe(404);
  });

  it("counts a version for the title and level, but not for settings", async () => {
    const api = await signedIn(alex);
    const quiz = await importSample(api, "photosynthesis");
    const level = { ages: { min: 11, max: 13 }, label: "Year 6–7", curriculum: null };
    const details = (await api("PUT", `/quizzes/${quiz.quizId}/details`, { title: " Plants ", level })).json().quiz;
    expect(details).toMatchObject({ title: "Plants", level, quizVersion: 2 });

    const settings = { resultVisibility: "score_only", descriptiveEvaluationDefault: null, allowAnswerUpload: true };
    const updated = (await api("PUT", `/quizzes/${quiz.quizId}/settings`, settings)).json().quiz;
    expect(updated).toMatchObject({ settings, quizVersion: 2 });
  });
});

describe("publishing and giving a quiz to children", () => {
  it("won't publish while questions have no answer", async () => {
    const api = await signedIn(alex);
    const quiz = await importSample(api, "water-cycle");
    const response = await api("POST", `/quizzes/${quiz.quizId}/publish`);
    expect(response.statusCode).toBe(409);
    expect(response.json().problems).toEqual([
      "Question 4 (5 in the source) has no answer yet",
      "Question 6 (7 in the source) has no answer yet",
    ]);
  });

  it("publishes a quiz whose questions all have answers", async () => {
    const api = await signedIn(alex);
    const quiz = await importSample(api, "photosynthesis");
    const published = (await api("POST", `/quizzes/${quiz.quizId}/publish`)).json().quiz;
    expect(published).toMatchObject({ status: "published", quizVersion: 1 });
  });

  it("gives a quiz to the account's own children only", async () => {
    const alexApi = await signedIn(alex);
    const samApi = await signedIn(sam);
    const mia = (await alexApi("POST", "/profiles", { name: "Mia", birthYear: 2018 })).json().account.profiles[0];
    const ava = (await samApi("POST", "/profiles", { name: "Ava", birthYear: 2016 })).json().account.profiles[0];
    const quiz = await importSample(alexApi, "photosynthesis");
    const url = `/quizzes/${quiz.quizId}/assignments`;

    expect((await alexApi("PUT", url, { profileIds: [ava.profileId] })).json().error).toBe("unknown_profile");
    const given = (await alexApi("PUT", url, { profileIds: [mia.profileId] })).json().quiz;
    expect(given).toMatchObject({ assignedProfileIds: [mia.profileId], quizVersion: 1 });
    expect((await alexApi("PUT", url, { profileIds: [] })).json().quiz.assignedProfileIds).toEqual([]);
  });

  it("deletes a quiz", async () => {
    const api = await signedIn(alex);
    const quiz = await importSample(api, "photosynthesis");
    expect((await api("DELETE", `/quizzes/${quiz.quizId}`)).statusCode).toBe(204);
    expect((await api("GET", `/quizzes/${quiz.quizId}`)).statusCode).toBe(404);
  });
});
