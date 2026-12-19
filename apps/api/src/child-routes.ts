import {
  childDevicesResponseSchema,
  childHomeSchema,
  childQuizSchema,
  deviceLinkCheckSchema,
  deviceLinkInputSchema,
  deviceLinkSchema,
  deviceRenameSchema,
  deviceSetupInputSchema,
  deviceSignInSchema,
  profileQuizzesResponseSchema,
  profileRemovalSchema,
  startedAttemptSchema,
  submissionSchema,
  submittedAttemptResponseSchema,
  UNKNOWN_DEVICE_NAME,
} from "@quizzie/contract";
import { eq } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  accountTimeZone,
  attemptState,
  earlierResults,
  findAttempt,
  findGivenQuiz,
  listChildQuizzes,
  quizViewFor,
  resultLevel,
  resultViewFor,
  startAttempt,
  submitAttempt,
} from "./attempts.ts";
import {
  deviceLink,
  findDeviceChild,
  findLinkChild,
  findOwnProfile,
  forgetDevice,
  listDevices,
  renameDevice,
  resetDeviceLink,
  setUpDevice,
  signOutDevice,
} from "./child-devices.ts";
import { type ChildProfileRow, quizzes } from "./db/schema.ts";
import { profileQuizzes } from "./profile-quizzes.ts";
import { whatRemovalDeletes } from "./profile-removal.ts";
import type { RouteHelpers } from "./quiz-routes.ts";

const profileParamsSchema = z.object({ profileId: z.uuid() });
const quizParamsSchema = z.object({ quizId: z.uuid() });
const deviceParamsSchema = z.object({ profileId: z.uuid(), deviceId: z.uuid() });

const PROFILE_NOT_FOUND = { error: "not_found", message: "No child profile with that id in this account" };
const DEVICE_NOT_FOUND = { error: "not_found", message: "No device with that id for this child" };
const QUIZ_NOT_GIVEN = { error: "not_found", message: "This quiz isn't one of yours" };
const ALREADY_SUBMITTED = { error: "already_submitted", message: "You've already done this quiz" };
const LINK_NOT_USABLE = {
  error: "link_not_usable",
  message: "This link doesn't work any more. Ask your parent for the new one.",
};

function deviceToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return token === "" ? null : token;
}

export function registerChildRoutes(
  app: FastifyInstance,
  { db, requireAccount, parse }: RouteHelpers,
  deviceLinkSecret: string,
) {
  async function requireOwnProfile(request: FastifyRequest, reply: FastifyReply): Promise<ChildProfileRow | null> {
    const account = await requireAccount(request, reply);
    if (!account) return null;
    const params = profileParamsSchema.safeParse(request.params);
    const profile = params.success ? await findOwnProfile(db, account.id, params.data.profileId) : null;
    if (!profile) await reply.code(404).send(PROFILE_NOT_FOUND);
    return profile;
  }

  async function requireChild(request: FastifyRequest, reply: FastifyReply): Promise<ChildProfileRow | null> {
    const token = deviceToken(request);
    const child = token ? await findDeviceChild(db, token) : null;
    if (!child) {
      await reply
        .code(401)
        .send({ error: "device_signed_out", message: "This device isn't set up for a child. Ask your parent." });
    }
    return child;
  }

  app.get("/profiles/:profileId/device-link", async (request, reply) => {
    const profile = await requireOwnProfile(request, reply);
    if (!profile) return reply;
    return deviceLinkSchema.parse({ token: deviceLink(deviceLinkSecret, profile) });
  });

  app.post("/profiles/:profileId/device-link/reset", async (request, reply) => {
    const profile = await requireOwnProfile(request, reply);
    if (!profile) return reply;
    return deviceLinkSchema.parse({ token: deviceLink(deviceLinkSecret, await resetDeviceLink(db, profile.id)) });
  });

  app.get("/profiles/:profileId/devices", async (request, reply) => {
    const profile = await requireOwnProfile(request, reply);
    if (!profile) return reply;
    return childDevicesResponseSchema.parse({ devices: await listDevices(db, profile.id) });
  });

  app.patch("/profiles/:profileId/devices/:deviceId", async (request, reply) => {
    const profile = await requireOwnProfile(request, reply);
    if (!profile) return reply;
    const input = await parse(deviceRenameSchema, request.body, reply);
    if (!input) return reply;
    const params = deviceParamsSchema.safeParse(request.params);
    if (!params.success || !(await renameDevice(db, profile.id, params.data.deviceId, input.name))) {
      return reply.code(404).send(DEVICE_NOT_FOUND);
    }
    return childDevicesResponseSchema.parse({ devices: await listDevices(db, profile.id) });
  });

  app.get("/profiles/:profileId/quizzes", async (request, reply) => {
    const profile = await requireOwnProfile(request, reply);
    if (!profile) return reply;
    return profileQuizzesResponseSchema.parse({ quizzes: await profileQuizzes(db, profile.id) });
  });

  app.get("/profiles/:profileId/removal", async (request, reply) => {
    const profile = await requireOwnProfile(request, reply);
    if (!profile) return reply;
    return profileRemovalSchema.parse(await whatRemovalDeletes(db, profile.id));
  });

  app.delete("/profiles/:profileId/devices/:deviceId", async (request, reply) => {
    const profile = await requireOwnProfile(request, reply);
    if (!profile) return reply;
    const params = deviceParamsSchema.safeParse(request.params);
    if (!params.success || !(await signOutDevice(db, profile.id, params.data.deviceId))) {
      return reply.code(404).send(DEVICE_NOT_FOUND);
    }
    return childDevicesResponseSchema.parse({ devices: await listDevices(db, profile.id) });
  });

  app.post("/child/device-link/check", async (request, reply) => {
    const input = await parse(deviceLinkInputSchema, request.body, reply);
    if (!input) return reply;
    const child = await findLinkChild(db, deviceLinkSecret, input.token);
    if (!child) return reply.code(410).send(LINK_NOT_USABLE);
    return deviceLinkCheckSchema.parse({ childName: child.name });
  });

  app.post("/child/devices", async (request, reply) => {
    const input = await parse(deviceSetupInputSchema, request.body, reply);
    if (!input) return reply;
    const child = await findLinkChild(db, deviceLinkSecret, input.token);
    if (!child) return reply.code(410).send(LINK_NOT_USABLE);
    const name = input.deviceName ?? UNKNOWN_DEVICE_NAME;
    const token = await setUpDevice(db, child.id, name, deviceToken(request));
    return reply.code(201).send(deviceSignInSchema.parse({ deviceToken: token, childName: child.name }));
  });

  app.delete("/child/devices/current", async (request, reply) => {
    const token = deviceToken(request);
    if (token) await forgetDevice(db, token);
    return reply.code(204).send();
  });

  app.get("/child/home", async (request, reply) => {
    const child = await requireChild(request, reply);
    if (!child) return reply;
    return childHomeSchema.parse({
      childName: child.name,
      avatarColor: child.avatarColor,
      quizzes: await listChildQuizzes(db, child),
    });
  });

  app.get("/child/quizzes/:quizId", async (request, reply) => {
    const child = await requireChild(request, reply);
    if (!child) return reply;
    const params = quizParamsSchema.safeParse(request.params);
    if (!params.success) return reply.code(404).send(QUIZ_NOT_GIVEN);
    const attempt = await findAttempt(db, child.id, params.data.quizId);
    const quiz =
      (await findGivenQuiz(db, child.id, params.data.quizId)) ??
      (attempt ? ((await db.select().from(quizzes).where(eq(quizzes.id, attempt.quizId)))[0] ?? null) : null);
    if (!quiz) return reply.code(404).send(QUIZ_NOT_GIVEN);
    const level = await resultLevel(db, child, quiz);
    return childQuizSchema.parse({
      view: await quizViewFor(db, child, quiz, attempt),
      attempt: attempt ? attemptState(attempt, level) : null,
      result: attempt?.status === "submitted" ? await resultViewFor(db, quiz, attempt, level) : null,
      earlier: await earlierResults(db, quiz, attempt, level),
      timeZone: await accountTimeZone(db, child),
    });
  });

  app.post("/child/quizzes/:quizId/attempt", async (request, reply) => {
    const child = await requireChild(request, reply);
    if (!child) return reply;
    const params = quizParamsSchema.safeParse(request.params);
    const quiz = params.success ? await findGivenQuiz(db, child.id, params.data.quizId) : null;
    if (!quiz) return reply.code(404).send(QUIZ_NOT_GIVEN);
    const attempt = await startAttempt(db, child.id, quiz.id);
    if (attempt.status === "submitted") return reply.code(409).send(ALREADY_SUBMITTED);
    return startedAttemptSchema.parse({
      view: await quizViewFor(db, child, quiz, attempt),
      attempt: attemptState(attempt, await resultLevel(db, child, quiz)),
    });
  });

  app.post("/child/quizzes/:quizId/attempt/submit", async (request, reply) => {
    const child = await requireChild(request, reply);
    if (!child) return reply;
    const params = quizParamsSchema.safeParse(request.params);
    const attempt = params.success ? await findAttempt(db, child.id, params.data.quizId) : null;
    if (!attempt) return reply.code(404).send({ error: "not_started", message: "Start the quiz before submitting it" });
    const submission = await parse(submissionSchema, request.body, reply);
    if (!submission) return reply;
    const [quiz] = await db.select().from(quizzes).where(eq(quizzes.id, attempt.quizId));
    if (!quiz) return reply.code(404).send(QUIZ_NOT_GIVEN);
    const outcome = await submitAttempt(db, quiz, attempt, submission);
    if (!outcome.ok) {
      return reply.code(400).send({
        error: "invalid_submission",
        message: "Some answers don't fit their questions",
        problems: outcome.problems,
      });
    }
    if (outcome.attempt.aiMarking) app.grading.start(outcome.attempt.id);
    const level = await resultLevel(db, child, quiz);
    return submittedAttemptResponseSchema.parse({
      attempt: attemptState(outcome.attempt, level),
      result: await resultViewFor(db, quiz, outcome.attempt, level),
      earlier: await earlierResults(db, quiz, outcome.attempt, level),
      timeZone: await accountTimeZone(db, child),
    });
  });
}
