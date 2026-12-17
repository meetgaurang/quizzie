import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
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
    deviceLinkSecret: "test-device-link-secret-0123456789abcdef",
    logLevel: "silent",
  });
  await app.ready();
  const headers = { authorization: `Bearer ${(await issuer.issueToken(identity)).accessToken}` };
  await app.inject({ method: "GET", url: "/me", headers });
  if (identity.seed?.isAppOwner) {
    await db.update(accounts).set({ isAppOwner: true }).where(eq(accounts.authUserId, identity.userId));
  }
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
  it("saves a draft with the account's marking and default points", async () => {
    const api = await signedIn(alex);
    const quiz = await importSample(api, "water-cycle");
    expect(quiz).toMatchObject({
      status: "draft",
      quizVersion: 1,
      title: "The water cycle",
      owner: { kind: "account" },
      settings: { shortAnswerEvaluation: "accepted_answers_only", descriptiveEvaluation: "ai_auto" },
      durationMinutes: 40,
      timeLimit: "not_enforced",
    });
    expect(quiz.sources).toEqual([expect.objectContaining({ sourceId: "s1", contentKind: "questions" })]);

    const byId = Object.fromEntries(quiz.questions.map((q: { id: string }) => [q.id, q]));
    expect(byId.q1).toMatchObject({ points: 1, fromAiQuestionId: "q1", editedAfterDraft: false });
    expect(byId.q5).toMatchObject({ points: 1, answerBasis: "none" });
    expect(byId.q6).toMatchObject({ type: "descriptive", points: 6 });
    for (const q of quiz.questions) expect(q).not.toHaveProperty("evaluation");
    expect(byId.q7).toMatchObject({ answerBasis: "none", points: null, rubric: null });
  });

  it("copies the account's marking defaults", async () => {
    const api = await signedIn(alex);
    const settings = {
      resultVisibility: "score_only",
      shortAnswerEvaluationDefault: "accepted_answers_then_ai",
      descriptiveEvaluationDefault: "manual",
      allowAnswerUpload: false,
      showQuestionPoints: true,
    };
    await api("PUT", "/me/settings", settings);
    const quiz = await importSample(api, "photosynthesis");
    expect(quiz.settings).toMatchObject({
      shortAnswerEvaluation: "accepted_answers_then_ai",
      descriptiveEvaluation: "manual",
    });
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

  it("is only for the app owner", async () => {
    const response = await (await signedIn(sam))("POST", "/quizzes/import", sample("photosynthesis"));
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: "forbidden", message: "Only the app owner can import quizzes" });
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
      [
        "PUT",
        `/quizzes/${quiz.quizId}/details`,
        { title: "Mine now", level: null, durationMinutes: null, timeLimit: "none" },
      ],
      ["POST", `/quizzes/${quiz.quizId}/publish`],
      ["DELETE", `/quizzes/${quiz.quizId}`],
    ] as const) {
      expect((await samApi(method, url, payload)).statusCode).toBe(404);
    }
    expect((await samApi("GET", "/quizzes/not-a-uuid")).statusCode).toBe(404);
  });

  it("needs a duration for a time limit, and shows the limit in the preview only when there is one", async () => {
    const api = await signedIn(alex);
    const quiz = await importSample(api, "photosynthesis");
    const detailsUrl = `/quizzes/${quiz.quizId}/details`;
    const previewLimit = async () => (await api("GET", `/quizzes/${quiz.quizId}/preview`)).json().timeLimit;
    expect(await previewLimit()).toEqual({ minutes: 15, enforced: false });

    const base = { title: quiz.title, level: quiz.level };
    expect((await api("PUT", detailsUrl, { ...base, durationMinutes: null, timeLimit: "enforced" })).statusCode).toBe(
      400,
    );

    await api("PUT", detailsUrl, { ...base, durationMinutes: 30, timeLimit: "enforced" });
    expect(await previewLimit()).toEqual({ minutes: 30, enforced: true });

    await api("PUT", detailsUrl, { ...base, durationMinutes: 30, timeLimit: "none" });
    expect(await previewLimit()).toBeNull();
  });

  it("shows question points in the preview unless the quiz or the account hides them", async () => {
    const api = await signedIn(alex);
    const quiz = await importSample(api, "shapes-and-fractions");
    const previewShows = async () => (await api("GET", `/quizzes/${quiz.quizId}/preview`)).json().showQuestionPoints;
    expect(await previewShows()).toBe(true);

    const account = (await api("GET", "/me")).json().account;
    await api("PUT", "/me/settings", { ...account.settings, showQuestionPoints: false });
    expect(await previewShows()).toBe(false);

    await api("PUT", `/quizzes/${quiz.quizId}/settings`, { ...quiz.settings, showQuestionPoints: true });
    expect(await previewShows()).toBe(true);
  });

  it("shows the child preview without answers", async () => {
    const api = await signedIn(alex);
    const quiz = await importSample(api, "shapes-and-fractions");
    const preview = await api("GET", `/quizzes/${quiz.quizId}/preview`);
    expect(preview.statusCode).toBe(200);
    expect(preview.json().questions).toHaveLength(quiz.questions.length);
    for (const key of ["correctOptionId", "correctOptionIds", "acceptedAnswers", "rubric", "sourceRefs"]) {
      expect(preview.body).not.toContain(`"${key}"`);
    }
  });
});

describe("editing a quiz", () => {
  it("changes a question's points, and counts the version", async () => {
    const api = await signedIn(alex);
    const quiz = await importSample(api, "water-cycle");
    const response = await api("PUT", `/quizzes/${quiz.quizId}/questions/q5/points`, { points: 2.5 });
    expect(response.statusCode).toBe(200);
    const updated = response.json().quiz;
    expect(updated.quizVersion).toBe(2);
    expect(updated.questions.find((q: { id: string }) => q.id === "q5")).toMatchObject({ points: 2.5 });
  });

  it("refuses points on a written question, and bad points", async () => {
    const api = await signedIn(alex);
    const quiz = await importSample(api, "water-cycle");
    const url = (questionId: string) => `/quizzes/${quiz.quizId}/questions/${questionId}/points`;
    expect((await api("PUT", url("q6"), { points: 3 })).json().error).toBe("points_from_rubric");
    expect((await api("PUT", url("q1"), { points: 0 })).statusCode).toBe(400);
    expect((await api("PUT", url("q99"), { points: 1 })).statusCode).toBe(404);
  });

  it("counts a version for the title, level, time limit and marking, but not for other settings", async () => {
    const api = await signedIn(alex);
    const quiz = await importSample(api, "photosynthesis");
    const level = { ages: { min: 11, max: 13 }, label: "Year 6–7", curriculum: null };
    const input = { title: " Plants ", level, durationMinutes: 25, timeLimit: "enforced" };
    const details = (await api("PUT", `/quizzes/${quiz.quizId}/details`, input)).json().quiz;
    expect(details).toMatchObject({
      title: "Plants",
      level,
      durationMinutes: 25,
      timeLimit: "enforced",
      quizVersion: 2,
    });

    const settingsUrl = `/quizzes/${quiz.quizId}/settings`;
    const settings = { ...quiz.settings, resultVisibility: "score_only", showQuestionPoints: false };
    const unmarked = (await api("PUT", settingsUrl, settings)).json().quiz;
    expect(unmarked).toMatchObject({ settings, quizVersion: 2 });

    const marking = { ...settings, shortAnswerEvaluation: "accepted_answers_then_ai", descriptiveEvaluation: "manual" };
    const marked = (await api("PUT", settingsUrl, marking)).json().quiz;
    expect(marked).toMatchObject({ settings: marking, quizVersion: 3 });
  });
});

describe("setting answers by hand", () => {
  type Question = { id: string; answerBasis: string; editedAfterDraft: boolean; points: number | null };
  const byId = (quiz: { questions: Question[] }, id: string) => quiz.questions.find((q) => q.id === id);

  it("fills missing answers, marks them entered by hand, and lets the quiz be published", async () => {
    const api = await signedIn(alex);
    const quiz = await importSample(api, "water-cycle");
    const url = (questionId: string) => `/quizzes/${quiz.quizId}/questions/${questionId}/answer`;

    const blank = await api("PUT", url("q5"), {
      type: "fill_in_blanks",
      blanks: [{ id: "b1", acceptedAnswers: [" condensation ", "Condensation"] }],
    });
    expect(blank.statusCode).toBe(200);
    expect(byId(blank.json().quiz, "q5")).toMatchObject({
      answerBasis: "manual_entry",
      editedAfterDraft: false,
      blanks: [{ id: "b1", acceptedAnswers: ["condensation", "Condensation"] }],
    });

    const rubric = [
      { criterion: "Uses the sun", description: "Says the sun heats the water.", maxPoints: 2 },
      { criterion: "Names a stage", description: "Names evaporation or condensation.", maxPoints: 1.5 },
    ];
    const written = (await api("PUT", url("q7"), { type: "descriptive", rubric, modelAnswer: null })).json().quiz;
    expect(byId(written, "q7")).toMatchObject({ answerBasis: "manual_entry", rubric, points: 3.5, modelAnswer: null });
    expect(written.quizVersion).toBe(3);

    const published = (await api("POST", `/quizzes/${quiz.quizId}/publish`)).json().quiz;
    expect(published.status).toBe("published");
  });

  it("replaces an answer from the key and records the correction", async () => {
    const api = await signedIn(alex);
    const quiz = await importSample(api, "shapes-and-fractions");
    const url = (questionId: string) => `/quizzes/${quiz.quizId}/questions/${questionId}/answer`;

    const order = (await api("PUT", url("q5"), { type: "ordering", correctOrder: ["i2", "i4", "i3", "i1"] })).json();
    expect(byId(order.quiz, "q5")).toMatchObject({
      answerBasis: "manual_entry",
      editedAfterDraft: true,
      correctOrder: ["i2", "i4", "i3", "i1"],
    });

    const same = (await api("PUT", url("q3"), { type: "true_false", correctAnswer: true })).json().quiz;
    expect(byId(same, "q3")).toMatchObject({ answerBasis: "answer_key", editedAfterDraft: false });
    expect(same.quizVersion).toBe(order.quiz.quizVersion);
  });

  it("refuses answers that don't fit the question", async () => {
    const api = await signedIn(alex);
    const quiz = await importSample(api, "shapes-and-fractions");
    const send = (questionId: string, answer: object) =>
      api("PUT", `/quizzes/${quiz.quizId}/questions/${questionId}/answer`, answer);

    const wrongType = await send("q3", { type: "short_answer", acceptedAnswers: ["yes"] });
    expect(wrongType.statusCode).toBe(400);
    expect(wrongType.json()).toMatchObject({ error: "invalid_answer" });

    const missingItem = (await send("q5", { type: "ordering", correctOrder: ["i1", "i2", "i3"] })).json();
    expect(missingItem.problems).toEqual([
      "Question 4 (5 in the source): correctOrder must list every item exactly once",
    ]);

    const halfMatched = await send("q6", { type: "matching", correctPairs: [{ leftId: "l1", rightId: "r1" }] });
    expect(halfMatched.json().problems[0]).toContain("needs exactly one pair for each left item");

    const missingBlank = await send("q7", { type: "fill_in_blanks", blanks: [{ id: "b1", acceptedAnswers: ["top"] }] });
    expect(missingBlank.json().problems).toEqual(["Give accepted answers for every blank, and only those blanks"]);

    expect((await send("q4", { type: "short_answer", acceptedAnswers: [" "] })).statusCode).toBe(400);
    expect((await send("q99", { type: "true_false", correctAnswer: false })).statusCode).toBe(404);
  });

  it("keeps fill-in answers to the word bank", async () => {
    const api = await signedIn(alex);
    const quiz = await importSample(api, "photosynthesis");
    const response = await api("PUT", `/quizzes/${quiz.quizId}/questions/q5/answer`, {
      type: "fill_in_blanks",
      blanks: [
        { id: "b1", acceptedAnswers: ["carbon dioxide"] },
        { id: "b2", acceptedAnswers: ["hydrogen"] },
      ],
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().problems).toEqual(["Question 5: every accepted answer of b2 must be in the word bank"]);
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

  it("gives a published quiz to the account's own children only", async () => {
    const alexApi = await signedIn(alex);
    const samApi = await signedIn(sam);
    const mia = (await alexApi("POST", "/profiles", { name: "Mia", birthYear: 2018 })).json().account.profiles[0];
    const ava = (await samApi("POST", "/profiles", { name: "Ava", birthYear: 2016 })).json().account.profiles[0];
    const quiz = await importSample(alexApi, "photosynthesis");
    const child = (profileId: string) => `/quizzes/${quiz.quizId}/children/${profileId}`;

    const draft = await alexApi("PUT", child(mia.profileId));
    expect(draft.statusCode).toBe(409);
    expect(draft.json().error).toBe("not_published");

    await alexApi("POST", `/quizzes/${quiz.quizId}/publish`);
    expect((await alexApi("PUT", child(ava.profileId))).statusCode).toBe(404);
    expect((await alexApi("PUT", child("not-a-uuid"))).statusCode).toBe(404);
    const given = (await alexApi("PUT", child(mia.profileId))).json().quiz;
    expect(given).toMatchObject({ assignedProfileIds: [mia.profileId], quizVersion: 1 });
    expect((await alexApi("PUT", child(mia.profileId))).json().quiz.assignedProfileIds).toEqual([mia.profileId]);
    expect((await alexApi("DELETE", child(mia.profileId))).json().quiz.assignedProfileIds).toEqual([]);
    expect((await alexApi("DELETE", child(ava.profileId))).statusCode).toBe(404);
  });

  it("deletes a quiz", async () => {
    const api = await signedIn(alex);
    const quiz = await importSample(api, "photosynthesis");
    expect((await api("DELETE", `/quizzes/${quiz.quizId}`)).statusCode).toBe(204);
    expect((await api("GET", `/quizzes/${quiz.quizId}`)).statusCode).toBe(404);
  });
});
