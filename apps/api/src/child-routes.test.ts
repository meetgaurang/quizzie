import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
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

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

let issuer: DevIssuer;
let app: FastifyInstance;

function call(method: Method, url: string, payload?: object, token?: string) {
  return app.inject({
    method,
    url,
    ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}),
    ...(payload ? { payload } : {}),
  });
}

async function signedIn(identity: DevIdentity) {
  const token = (await issuer.issueToken(identity)).accessToken;
  await call("GET", "/me", undefined, token);
  if (identity.seed?.isAppOwner) {
    await db.update(accounts).set({ isAppOwner: true }).where(eq(accounts.authUserId, identity.userId));
  }
  return (method: Method, url: string, payload?: object) => call(method, url, payload, token);
}

type ParentApi = Awaited<ReturnType<typeof signedIn>>;

async function addChild(api: ParentApi, name: string) {
  const response = await api("POST", "/profiles", { name, birthYear: 2016 });
  const profile = response.json().account.profiles.find((p: { name: string }) => p.name === name);
  return profile.profileId as string;
}

async function deviceLink(api: ParentApi, profileId: string) {
  return (await api("GET", `/profiles/${profileId}/device-link`)).json().token as string;
}

async function setUpDevice(api: ParentApi, profileId: string) {
  const token = await deviceLink(api, profileId);
  return (await call("POST", "/child/devices", { token })).json().deviceToken as string;
}

function sample(name: string): Record<string, unknown> {
  const path = join(import.meta.dirname, "..", "..", "..", "packages", "contract", "samples", `${name}.json`);
  return JSON.parse(readFileSync(path, "utf8"));
}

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
  });
  await app.ready();
});

beforeEach(async () => {
  await db.delete(accounts);
  await db.delete(appSettings);
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

describe("setting up a child's device", () => {
  it("sets up any number of devices with the child's link", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const token = await deviceLink(api, leo);
    expect(await deviceLink(api, leo)).toBe(token);

    expect((await call("POST", "/child/device-link/check", { token })).json()).toEqual({ childName: "Leo" });
    const first = await call("POST", "/child/devices", { token });
    expect(first.statusCode).toBe(201);
    expect(first.json().childName).toBe("Leo");
    const second = await call("POST", "/child/devices", { token });
    expect(second.statusCode).toBe(201);

    expect((await api("GET", `/profiles/${leo}/devices`)).json().devices).toHaveLength(2);
  });

  it("stops the old link working on reset, and keeps devices signed in", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const oldLink = await deviceLink(api, leo);
    const deviceToken = await setUpDevice(api, leo);

    const reset = await api("POST", `/profiles/${leo}/device-link/reset`);
    const newLink = reset.json().token;
    expect(newLink).not.toBe(oldLink);
    expect(await deviceLink(api, leo)).toBe(newLink);

    const refused = await call("POST", "/child/devices", { token: oldLink });
    expect(refused.statusCode).toBe(410);
    expect(refused.json().error).toBe("link_not_usable");
    expect((await call("POST", "/child/device-link/check", { token: oldLink })).statusCode).toBe(410);
    expect((await call("POST", "/child/devices", { token: newLink })).statusCode).toBe(201);
    expect((await call("GET", "/child/home", undefined, deviceToken)).statusCode).toBe(200);
  });

  it("refuses a link that was changed or belongs to no child", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const token = await deviceLink(api, leo);
    const [id, signature = ""] = token.split(".");
    const changed = `${id}.${signature.startsWith("A") ? "B" : "A"}${signature.slice(1)}`;
    for (const bad of [changed, `AAAAAAAAAAAAAAAAAAAAAA.${signature}`, "not-a-link"]) {
      expect((await call("POST", "/child/devices", { token: bad })).statusCode).toBe(410);
    }
  });

  it("replaces the device's old sign-in when it's set up again", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const mia = await addChild(api, "Mia");
    const asMia = await setUpDevice(api, mia);

    const switched = await call("POST", "/child/devices", { token: await deviceLink(api, leo) }, asMia);
    expect(switched.json().childName).toBe("Leo");
    expect((await call("GET", "/child/home", undefined, asMia)).statusCode).toBe(401);
    expect((await api("GET", `/profiles/${mia}/devices`)).json().devices).toEqual([]);
    expect((await api("GET", `/profiles/${leo}/devices`)).json().devices).toHaveLength(1);
  });

  it("names a device from what it sends, and lets the parent rename it", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const token = await deviceLink(api, leo);
    await call("POST", "/child/devices", { token, deviceName: "  Safari on iPad  " });
    await call("POST", "/child/devices", { token });
    const devices = (await api("GET", `/profiles/${leo}/devices`)).json().devices;
    expect(devices.map((d: { name: string }) => d.name).sort()).toEqual(["Safari on iPad", "Unknown device"]);

    const ipad = devices.find((d: { name: string }) => d.name === "Safari on iPad");
    const path = `/profiles/${leo}/devices/${ipad.deviceId}`;
    const renamed = await api("PATCH", path, { name: "Leo's iPad" });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json().devices.map((d: { name: string }) => d.name)).toContain("Leo's iPad");
    expect((await api("PATCH", path, { name: "   " })).statusCode).toBe(400);
    expect((await api("PATCH", path, { name: "x".repeat(61) })).statusCode).toBe(400);

    const samApi = await signedIn(sam);
    expect((await samApi("PATCH", path, { name: "Mine now" })).statusCode).toBe(404);
  });

  it("only shows links and devices for the account's own children", async () => {
    const alexApi = await signedIn(alex);
    const samApi = await signedIn(sam);
    const leo = await addChild(alexApi, "Leo");
    expect((await samApi("GET", `/profiles/${leo}/device-link`)).statusCode).toBe(404);
    expect((await samApi("POST", `/profiles/${leo}/device-link/reset`)).statusCode).toBe(404);
    expect((await samApi("GET", `/profiles/${leo}/devices`)).statusCode).toBe(404);
  });

  it("lists a child's devices and signs one out", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const deviceToken = await setUpDevice(api, leo);
    expect((await call("GET", "/child/home", undefined, deviceToken)).statusCode).toBe(200);

    const devices = (await api("GET", `/profiles/${leo}/devices`)).json().devices;
    expect(devices).toHaveLength(1);
    const signedOut = await api("DELETE", `/profiles/${leo}/devices/${devices[0].deviceId}`);
    expect(signedOut.json().devices).toEqual([]);

    const home = await call("GET", "/child/home", undefined, deviceToken);
    expect(home.statusCode).toBe(401);
    expect(home.json().error).toBe("device_signed_out");
  });

  it("lets a device sign itself out", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const deviceToken = await setUpDevice(api, leo);
    const otherDevice = await setUpDevice(api, leo);

    expect((await call("DELETE", "/child/devices/current", undefined, deviceToken)).statusCode).toBe(204);
    expect((await call("GET", "/child/home", undefined, deviceToken)).statusCode).toBe(401);
    expect((await call("GET", "/child/home", undefined, otherDevice)).statusCode).toBe(200);
    expect((await api("GET", `/profiles/${leo}/devices`)).json().devices).toHaveLength(1);
    expect((await call("DELETE", "/child/devices/current", undefined, deviceToken)).statusCode).toBe(204);
  });

  it("signs devices out when the child is removed", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const deviceToken = await setUpDevice(api, leo);
    await api("DELETE", `/profiles/${leo}`);
    expect((await call("GET", "/child/home", undefined, deviceToken)).statusCode).toBe(401);
  });
});

describe("a child's home", () => {
  it("lists only published quizzes given to that child", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const mia = await addChild(api, "Mia");
    const deviceToken = await setUpDevice(api, leo);

    const given = (await api("POST", "/quizzes/import", sample("photosynthesis"))).json().quiz;
    await api("POST", `/quizzes/${given.quizId}/publish`);
    await api("PUT", `/quizzes/${given.quizId}/children/${leo}`);
    const forMia = (await api("POST", "/quizzes/import", sample("shapes-and-fractions"))).json().quiz;
    await api("POST", `/quizzes/${forMia.quizId}/publish`);
    await api("PUT", `/quizzes/${forMia.quizId}/children/${mia}`);
    await api("POST", "/quizzes/import", sample("water-cycle"));

    const home = (await call("GET", "/child/home", undefined, deviceToken)).json();
    expect(home.childName).toBe("Leo");
    expect(home.quizzes.map((q: { quizId: string }) => q.quizId)).toEqual([given.quizId]);
    expect(home.quizzes[0]).toMatchObject({ title: given.title, questionCount: given.questions.length });
  });

  it("refuses a request without a device sign-in", async () => {
    expect((await call("GET", "/child/home")).statusCode).toBe(401);
    expect((await call("GET", "/child/home", undefined, "not-a-real-token")).statusCode).toBe(401);
  });
});

it("doesn't treat a parent's sign-in as a child's device", async () => {
  const token = (await issuer.issueToken(alex)).accessToken;
  expect((await call("GET", "/child/home", undefined, token)).statusCode).toBe(401);
});

type QuizQuestion = { id: string; type: string; prompt: string; points: number; correctOptionId?: string };

async function giveQuiz(api: ParentApi, profileId: string, name = "photosynthesis") {
  const quiz = (await api("POST", "/quizzes/import", sample(name))).json().quiz;
  const published = await api("POST", `/quizzes/${quiz.quizId}/publish`);
  expect(published.statusCode, published.body).toBe(200);
  await api("PUT", `/quizzes/${quiz.quizId}/children/${profileId}`);
  return quiz as { quizId: string; quizVersion: number; questions: QuizQuestion[] };
}

function skipEverything(questions: { id: string }[]) {
  return { answers: questions.map((q) => ({ questionId: q.id, answer: null })) };
}

describe("taking a quiz", () => {
  it("starts once, carries on the same attempt, and marks it on submit", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const device = await setUpDevice(api, leo);
    const quiz = await giveQuiz(api, leo);
    const base = `/child/quizzes/${quiz.quizId}`;

    const before = (await call("GET", base, undefined, device)).json();
    expect(before.attempt).toBeNull();
    expect(before.view.questions).toHaveLength(quiz.questions.length);
    expect(JSON.stringify(before.view)).not.toContain("correctOptionId");

    const started = (await call("POST", `${base}/attempt`, undefined, device)).json();
    expect(started.attempt.status).toBe("in_progress");
    const again = (await call("POST", `${base}/attempt`, undefined, device)).json();
    expect(again.attempt.attemptId).toBe(started.attempt.attemptId);

    const single = quiz.questions.find((q) => q.type === "single_choice");
    if (!single?.correctOptionId) throw new Error("Expected a single choice question with an answer");
    const answers = skipEverything(quiz.questions).answers.map((entry) =>
      entry.questionId === single.id
        ? { questionId: single.id, answer: { type: "single_choice", optionId: single.correctOptionId } }
        : entry,
    );
    const submitted = await call("POST", `${base}/attempt/submit`, { answers }, device);
    expect(submitted.statusCode).toBe(200);
    const maxScore = quiz.questions.reduce((sum, q) => sum + q.points, 0);
    expect(submitted.json().attempt).toMatchObject({
      status: "submitted",
      marks: { score: single.points, maxScore, awaitingMarking: false },
    });
    const { result } = submitted.json();
    expect(result.level).toBe("score_results_and_answers");
    expect(result.questions).toHaveLength(quiz.questions.length);
    const singleNumber = quiz.questions.indexOf(single) + 1;
    expect(result.questions[singleNumber - 1]).toMatchObject({
      number: singleNumber,
      outcome: { kind: "result", result: "correct" },
      prompt: single.prompt,
    });
    expect(JSON.stringify(result)).not.toMatch(/explanation|modelAnswer|rubric|acceptedAnswers/);

    const twice = await call("POST", `${base}/attempt/submit`, { answers }, device);
    expect(twice.json().attempt.attemptId).toBe(started.attempt.attemptId);
    const restart = await call("POST", `${base}/attempt`, undefined, device);
    expect(restart.statusCode).toBe(409);
    expect(restart.json().error).toBe("already_submitted");
  });

  it("refuses a submission that doesn't fit the quiz", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const device = await setUpDevice(api, leo);
    const quiz = await giveQuiz(api, leo);
    const base = `/child/quizzes/${quiz.quizId}`;
    expect((await call("POST", `${base}/attempt/submit`, skipEverything(quiz.questions), device)).statusCode).toBe(404);

    await call("POST", `${base}/attempt`, undefined, device);
    const missing = await call("POST", `${base}/attempt/submit`, { answers: [] }, device);
    expect(missing.statusCode).toBe(400);
    expect(missing.json().problems).toHaveLength(quiz.questions.length);
    expect((await call("GET", base, undefined, device)).json().attempt.status).toBe("in_progress");
  });

  it("only lets a child start a published quiz given to them", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const mia = await addChild(api, "Mia");
    const device = await setUpDevice(api, leo);
    const forMia = await giveQuiz(api, mia);
    const draft = (await api("POST", "/quizzes/import", sample("water-cycle"))).json().quiz;
    for (const quizId of [forMia.quizId, draft.quizId]) {
      expect((await call("GET", `/child/quizzes/${quizId}`, undefined, device)).statusCode).toBe(404);
      expect((await call("POST", `/child/quizzes/${quizId}/attempt`, undefined, device)).statusCode).toBe(404);
    }
  });

  it("keeps the version a child started when the parent edits mid-attempt", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const device = await setUpDevice(api, leo);
    const quiz = await giveQuiz(api, leo);
    const base = `/child/quizzes/${quiz.quizId}`;
    await call("POST", `${base}/attempt`, undefined, device);

    const parentView = (await api("GET", `/quizzes/${quiz.quizId}`)).json().quiz;
    expect(parentView.attemptsInProgress).toEqual([
      { profileId: leo, childName: "Leo", startedAt: expect.any(String) },
    ]);

    const first = quiz.questions.find((q) => q.type !== "descriptive");
    if (!first) throw new Error("Expected a question with its own points");
    const edited = await api("PUT", `/quizzes/${quiz.quizId}/questions/${first.id}/points`, { points: 50 });
    expect(edited.json().quiz.quizVersion).toBe(quiz.quizVersion + 1);

    const carryOn = (await call("GET", base, undefined, device)).json();
    expect(carryOn.view.quizVersion).toBe(quiz.quizVersion);
    const submitted = (await call("POST", `${base}/attempt/submit`, skipEverything(quiz.questions), device)).json();
    expect(submitted.attempt.marks.maxScore).toBe(quiz.questions.reduce((sum, q) => sum + q.points, 0));
    expect(submitted.result.questions).toHaveLength(quiz.questions.length);
    expect((await api("GET", `/quizzes/${quiz.quizId}`)).json().quiz.attemptsInProgress).toEqual([]);
  });

  it("won't take a child off a quiz they're taking until they submit it", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const mia = await addChild(api, "Mia");
    const device = await setUpDevice(api, leo);
    const quiz = await giveQuiz(api, leo);
    await api("PUT", `/quizzes/${quiz.quizId}/children/${mia}`);
    const base = `/child/quizzes/${quiz.quizId}`;
    await call("POST", `${base}/attempt`, undefined, device);
    expect((await api("GET", `/quizzes/${quiz.quizId}`)).json().quiz.attemptsInProgress).toEqual([
      { profileId: leo, childName: "Leo", startedAt: expect.any(String) },
    ]);

    const refused = await api("DELETE", `/quizzes/${quiz.quizId}/children/${leo}`);
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({
      error: "child_mid_quiz",
      message: "Leo has started this quiz and can't be unassigned until it's submitted",
    });
    expect((await api("GET", `/quizzes/${quiz.quizId}`)).json().quiz.assignedProfileIds).toContain(leo);
    const miaOff = await api("DELETE", `/quizzes/${quiz.quizId}/children/${mia}`);
    expect(miaOff.json().quiz.assignedProfileIds).toEqual([leo]);

    await call("POST", `${base}/attempt/submit`, skipEverything(quiz.questions), device);
    expect((await api("DELETE", `/quizzes/${quiz.quizId}/children/${leo}`)).statusCode).toBe(200);
    expect((await call("GET", base, undefined, device)).json().attempt.status).toBe("submitted");
  });

  it("shows started and finished quizzes on the child's home", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const device = await setUpDevice(api, leo);
    const done = await giveQuiz(api, leo, "photosynthesis");
    const started = await giveQuiz(api, leo, "photosynthesis");
    const untouched = await giveQuiz(api, leo, "shapes-and-fractions");
    await call("POST", `/child/quizzes/${done.quizId}/attempt`, undefined, device);
    const typed = done.questions.map((q) => ({
      questionId: q.id,
      answer: q.type === "descriptive" ? { type: "descriptive", kind: "text", text: "Plants use sunlight" } : null,
    }));
    await call("POST", `/child/quizzes/${done.quizId}/attempt/submit`, { answers: typed }, device);
    await call("POST", `/child/quizzes/${started.quizId}/attempt`, undefined, device);
    await api("DELETE", `/quizzes/${done.quizId}/children/${leo}`);

    const home = (await call("GET", "/child/home", undefined, device)).json();
    const state = (quizId: string) => home.quizzes.find((q: { quizId: string }) => q.quizId === quizId)?.attempt;
    expect(state(untouched.quizId)).toBeNull();
    expect(state(started.quizId)).toMatchObject({ status: "in_progress" });
    expect(state(done.quizId)).toMatchObject({
      status: "submitted",
      marks: { awaitingMarking: true, score: null },
    });
  });

  it("shows a child only what the result setting allows", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const device = await setUpDevice(api, leo);
    const quiz = await giveQuiz(api, leo);
    const base = `/child/quizzes/${quiz.quizId}`;
    await call("POST", `${base}/attempt`, undefined, device);
    await call("POST", `${base}/attempt/submit`, skipEverything(quiz.questions), device);

    const seen = async () => {
      const page = (await call("GET", base, undefined, device)).json();
      const home = (await call("GET", "/child/home", undefined, device)).json();
      const listed = home.quizzes.find((q: { quizId: string }) => q.quizId === quiz.quizId).attempt;
      return { marks: page.attempt.marks, listed: listed.marks, result: page.result };
    };
    const settings = (await api("GET", `/quizzes/${quiz.quizId}`)).json().quiz.settings;
    const setQuizLevel = (resultVisibility: string | null) =>
      api("PUT", `/quizzes/${quiz.quizId}/settings`, { ...settings, resultVisibility });

    await setQuizLevel("nothing");
    expect(await seen()).toEqual({ marks: null, listed: null, result: { level: "nothing" } });
    expect((await call("GET", base, undefined, device)).json()).toMatchObject({ earlier: [], timeZone: null });

    await setQuizLevel("score_only");
    const scoreOnly = await seen();
    expect(scoreOnly.result).toEqual({ level: "score_only" });
    expect(scoreOnly.marks).toMatchObject({ maxScore: expect.any(Number) });
    expect(scoreOnly.listed).toEqual(scoreOnly.marks);

    await setQuizLevel("score_and_results");
    const results = (await seen()).result;
    expect(results.questions[0]).toEqual({ number: 1, outcome: expect.any(Object) });

    await setQuizLevel(null);
    expect((await seen()).result.level).toBe("score_results_and_answers");
    const account = (await api("GET", "/me")).json().account.settings;
    await api("PUT", "/me/settings", { ...account, resultVisibility: "nothing" });
    expect((await seen()).marks).toBeNull();
  });
});

describe("reassigning a quiz", () => {
  const finishedQuiz = async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const device = await setUpDevice(api, leo);
    const quiz = await giveQuiz(api, leo);
    const base = `/child/quizzes/${quiz.quizId}`;
    const first = (await call("POST", `${base}/attempt`, undefined, device)).json().attempt;
    await call("POST", `${base}/attempt/submit`, skipEverything(quiz.questions), device);
    const reassignUrl = `/quizzes/${quiz.quizId}/children/${leo}/reassign`;
    const parentQuiz = async () => (await api("GET", `/quizzes/${quiz.quizId}`)).json().quiz;
    const home = async () =>
      (await call("GET", "/child/home", undefined, device))
        .json()
        .quizzes.find((q: { quizId: string }) => q.quizId === quiz.quizId);
    return { api, leo, device, quiz, base, first, reassignUrl, parentQuiz, home };
  };

  it("gives a finished quiz again as a new attempt on the current version, keeping the first", async () => {
    const { api, leo, device, quiz, base, first, reassignUrl, parentQuiz, home } = await finishedQuiz();
    expect((await parentQuiz()).finished).toEqual([
      {
        profileId: leo,
        attemptsSubmitted: 1,
        lastSubmittedAt: expect.any(String),
        marks: expect.objectContaining({ maxScore: expect.any(Number) }),
        toMark: 0,
        next: "nothing",
      },
    ]);

    const reassigned = await api("POST", reassignUrl);
    expect(reassigned.statusCode).toBe(200);
    expect(reassigned.json().quiz.finished[0].next).toBe("reassigned");
    expect((await home()).attempt).toBeNull();
    expect((await call("GET", base, undefined, device)).json()).toMatchObject({
      attempt: null,
      result: null,
      earlier: [],
    });

    const first2 = quiz.questions.find((q) => q.type !== "descriptive");
    if (!first2) throw new Error("Expected a question with its own points");
    await api("PUT", `/quizzes/${quiz.quizId}/questions/${first2.id}/points`, { points: 40 });

    const second = (await call("POST", `${base}/attempt`, undefined, device)).json();
    expect(second.attempt.attemptId).not.toBe(first.attemptId);
    expect(second.view.quizVersion).toBe(quiz.quizVersion + 1);
    expect((await parentQuiz()).finished[0].next).toBe("taking_again");
    expect((await api("POST", reassignUrl)).json().error).toBe("taking_it");

    const submitted = (await call("POST", `${base}/attempt/submit`, skipEverything(quiz.questions), device)).json();
    expect(submitted.earlier).toEqual([
      {
        attempt: expect.objectContaining({ attemptId: first.attemptId, status: "submitted" }),
        result: expect.objectContaining({ level: "score_results_and_answers" }),
      },
    ]);
    const page = (await call("GET", base, undefined, device)).json();
    expect(page.earlier.map((e: { attempt: { attemptId: string } }) => e.attempt.attemptId)).toEqual([first.attemptId]);
    expect(page.earlier[0].attempt.marks.maxScore).not.toBe(page.attempt.marks.maxScore);
    const done = (await parentQuiz()).finished[0];
    expect(done).toMatchObject({ attemptsSubmitted: 2, next: "nothing" });
    expect(done.marks.maxScore).toBe((await home()).attempt.marks.maxScore);
    expect((await call("POST", `${base}/attempt`, undefined, device)).statusCode).toBe(409);
  });

  it("can be cancelled until the child starts again", async () => {
    const { api, device, base, reassignUrl, parentQuiz, home } = await finishedQuiz();
    expect((await api("DELETE", reassignUrl)).json().error).toBe("not_reassigned");
    await api("POST", reassignUrl);
    const cancelled = await api("DELETE", reassignUrl);
    expect(cancelled.statusCode).toBe(200);
    expect((await parentQuiz()).finished[0].next).toBe("nothing");
    expect((await home()).attempt.status).toBe("submitted");

    await api("POST", reassignUrl);
    await call("POST", `${base}/attempt`, undefined, device);
    expect((await api("DELETE", reassignUrl)).json().error).toBe("taking_it");
  });

  it("gives the quiz back to a child who was taken off, and refuses children who haven't finished", async () => {
    const { api, leo, quiz, reassignUrl, home } = await finishedQuiz();
    await api("DELETE", `/quizzes/${quiz.quizId}/children/${leo}`);
    expect((await home()).attempt.status).toBe("submitted");
    await api("POST", reassignUrl);
    expect((await api("GET", `/quizzes/${quiz.quizId}`)).json().quiz.assignedProfileIds).toEqual([leo]);
    expect((await home()).attempt).toBeNull();

    const mia = await addChild(api, "Mia");
    expect((await api("POST", `/quizzes/${quiz.quizId}/children/${mia}/reassign`)).json().error).toBe("not_finished");
    const bob = await signedIn(sam);
    const other = await addChild(bob, "Bob");
    expect((await api("POST", `/quizzes/${quiz.quizId}/children/${other}/reassign`)).statusCode).toBe(404);
  });
});

describe("marking answers by the parent", () => {
  type Row = {
    questionId: string;
    marking: { by: string; form?: { kind: string; parts?: { id: string; matched: boolean }[] } };
  };

  const submitted = async (settings: Record<string, string>) => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const device = await setUpDevice(api, leo);
    const given = await giveQuiz(api, leo);
    const current = (await api("GET", `/quizzes/${given.quizId}`)).json().quiz;
    const quiz = (await api("PUT", `/quizzes/${given.quizId}/settings`, { ...current.settings, ...settings })).json()
      .quiz;
    const byType = (type: string) => quiz.questions.find((q: { type: string }) => q.type === type);
    const short = byType("short_answer");
    const blanks = byType("fill_in_blanks");
    const written = byType("descriptive");
    const answers = quiz.questions.map((q: { id: string }) => {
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
    await call("POST", `${base}/attempt/submit`, { answers }, device);
    const resultsUrl = `/quizzes/${quiz.quizId}/children/${leo}/attempts`;
    const results = async () => (await api("GET", resultsUrl)).json().attempts;
    const [attempt] = await results();
    const markUrl = (questionId: string) =>
      `/quizzes/${quiz.quizId}/attempts/${attempt.attemptId}/questions/${questionId}/mark`;
    const row = (questionId: string): Row => attempt.questions.find((r: Row) => r.questionId === questionId);
    return { api, leo, device, quiz, base, short, blanks, written, attempt, results, resultsUrl, markUrl, row };
  };

  it("lets the parent mark written answers and unmatched short answers, then gives the child the score", async () => {
    const { api, leo, device, quiz, base, short, blanks, written, attempt, results, resultsUrl, markUrl, row } =
      await submitted({ shortAnswerEvaluation: "accepted_answers_then_parent", descriptiveEvaluation: "manual" });

    expect(attempt).toMatchObject({ attemptNumber: 1, toMark: 3, marks: { score: null, awaitingMarking: true } });
    expect(row(short.id).marking).toEqual({ by: "you", form: { kind: "right_or_wrong" }, mark: null });
    expect(row(blanks.id).marking.form?.parts?.map((part) => [part.id, part.matched])).toEqual([
      ["b1", true],
      ["b2", false],
    ]);
    expect(row(written.id).marking.form?.kind).toBe("rubric");
    expect(quiz.questions.filter((q: { id: string }) => row(q.id).marking.by === "automatic")).toHaveLength(3);
    const parentQuiz = async () => (await api("GET", `/quizzes/${quiz.quizId}`)).json().quiz;
    expect((await parentQuiz()).finished[0].toMark).toBe(3);
    const listed = (await api("GET", "/quizzes"))
      .json()
      .quizzes.find((q: { quizId: string }) => q.quizId === quiz.quizId);
    expect(listed.toMark).toEqual([{ profileId: leo, count: 3 }]);

    const single = quiz.questions.find((q: { type: string }) => q.type === "single_choice");
    expect((await api("PUT", markUrl(single.id), { kind: "right_or_wrong", right: true })).json().error).toBe(
      "not_yours",
    );
    expect((await api("PUT", markUrl(short.id), { kind: "parts", rightPartIds: [] })).json().error).toBe("wrong_kind");
    expect((await api("PUT", markUrl(blanks.id), { kind: "parts", rightPartIds: ["b1"] })).json().error).toBe(
      "out_of_range",
    );
    expect((await api("PUT", markUrl(written.id), { kind: "rubric", criterionPoints: [2, 0] })).json().error).toBe(
      "out_of_range",
    );

    const afterShort = (await api("PUT", markUrl(short.id), { kind: "right_or_wrong", right: true })).json()
      .attempts[0];
    expect(afterShort.toMark).toBe(2);
    await api("PUT", markUrl(blanks.id), { kind: "parts", rightPartIds: ["b2"] });
    const done = (await api("PUT", markUrl(written.id), { kind: "rubric", criterionPoints: [1, 0.5] })).json()
      .attempts[0];
    expect(done).toMatchObject({ toMark: 0, marks: { awaitingMarking: false } });
    expect(done.questions.find((r: Row) => r.questionId === written.id)).toMatchObject({
      outcome: { kind: "points", pointsAwarded: 1.5, maxPoints: 2 },
      marking: { mark: { kind: "rubric", criterionPoints: [1, 0.5] } },
    });
    const childView = (await call("GET", base, undefined, device)).json();
    expect(childView.attempt.marks).toEqual(done.marks);
    expect((await parentQuiz()).finished[0].toMark).toBe(0);

    const changed = (await api("PUT", markUrl(short.id), { kind: "right_or_wrong", right: false })).json().attempts[0];
    expect(changed.marks.score).toBe(done.marks.score - short.points);
    expect((await results())[0].marks).toEqual(changed.marks);

    const samApi = await signedIn(sam);
    expect((await samApi("GET", resultsUrl)).statusCode).toBe(404);
    expect((await samApi("PUT", markUrl(short.id), { kind: "right_or_wrong", right: true })).statusCode).toBe(404);
  });

  it("says what removing a child deletes before it's removed", async () => {
    const { api, leo } = await submitted({
      shortAnswerEvaluation: "accepted_answers_then_parent",
      descriptiveEvaluation: "manual",
    });
    const removalUrl = `/profiles/${leo}/removal`;
    await setUpDevice(api, leo);
    const second = await giveQuiz(api, leo, "shapes-and-fractions");
    const device = await setUpDevice(api, leo);
    await call("POST", `/child/quizzes/${second.quizId}/attempt`, undefined, device);

    expect((await api("GET", removalUrl)).json()).toEqual({
      devices: 3,
      quizzes: 2,
      finishedAttempts: 1,
      attemptsInProgress: 1,
      answersToMark: 3,
    });

    const mia = await addChild(api, "Mia");
    expect((await api("GET", `/profiles/${mia}/removal`)).json()).toEqual({
      devices: 0,
      quizzes: 0,
      finishedAttempts: 0,
      attemptsInProgress: 0,
      answersToMark: 0,
    });
    const bob = await addChild(await signedIn(sam), "Bob");
    expect((await api("GET", `/profiles/${bob}/removal`)).statusCode).toBe(404);
  });

  it("leaves answers for the AI waiting, and doesn't count them for the parent", async () => {
    const { written, short, attempt, markUrl, row, api } = await submitted({
      shortAnswerEvaluation: "accepted_answers_then_ai",
      descriptiveEvaluation: "ai_auto",
    });
    expect(attempt).toMatchObject({ toMark: 0, marks: { awaitingMarking: true } });
    expect(row(written.id).marking).toEqual({ by: "ai" });
    expect(row(short.id).marking).toEqual({ by: "ai" });
    expect((await api("PUT", markUrl(written.id), { kind: "rubric", criterionPoints: [1, 1] })).json().error).toBe(
      "not_yours",
    );
  });
});

describe("a child's quizzes for the parent", () => {
  it("lists every quiz given to or taken by the child, with where they're up to", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const device = await setUpDevice(api, leo);
    const toDo = await giveQuiz(api, leo, "shapes-and-fractions");
    const taken = await giveQuiz(api, leo);
    const base = `/child/quizzes/${taken.quizId}`;
    await call("POST", `${base}/attempt`, undefined, device);
    await call("POST", `${base}/attempt/submit`, skipEverything(taken.questions), device);
    const list = async () =>
      Object.fromEntries(
        (await api("GET", `/profiles/${leo}/quizzes`))
          .json()
          .quizzes.map((quiz: { quizId: string }) => [quiz.quizId, quiz]),
      );

    expect(await list()).toEqual({
      [toDo.quizId]: {
        quizId: toDo.quizId,
        title: expect.any(String),
        assigned: true,
        takingSince: null,
        finished: null,
      },
      [taken.quizId]: {
        quizId: taken.quizId,
        title: expect.any(String),
        assigned: true,
        takingSince: null,
        finished: expect.objectContaining({ profileId: leo, attemptsSubmitted: 1, next: "nothing" }),
      },
    });

    await api("POST", `/quizzes/${taken.quizId}/children/${leo}/reassign`);
    await call("POST", `${base}/attempt`, undefined, device);
    const retaking = (await list())[taken.quizId];
    expect(retaking.takingSince).toEqual(expect.any(String));
    expect(retaking.finished.next).toBe("taking_again");

    const mia = await addChild(api, "Mia");
    expect((await api("GET", `/profiles/${mia}/quizzes`)).json()).toEqual({ quizzes: [] });
    const bob = await addChild(await signedIn(sam), "Bob");
    expect((await api("GET", `/profiles/${bob}/quizzes`)).statusCode).toBe(404);
  });
});
