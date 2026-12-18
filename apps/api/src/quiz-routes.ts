import {
  childResultsResponseSchema,
  extractionResponseSchema,
  markInputSchema,
  parentQuizResponseSchema,
  publishProblems,
  questionAnswerInputSchema,
  questionPointsInputSchema,
  quizDetailsInputSchema,
  quizListResponseSchema,
  quizSettingsSchema,
  sourcesFromAssessments,
  toAnswerFreeView,
} from "@quizzie/contract";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { assignChild, cancelReassign, reassign, unassignChild } from "./attempts.ts";
import type { Database } from "./db/client.ts";
import type { AccountRow, QuizRow } from "./db/schema.ts";
import { childResults, markAnswer, ownsChild } from "./parent-marking.ts";
import {
  createQuizFromImport,
  deleteQuiz,
  findQuiz,
  getMaxQuestionsPerQuiz,
  importProblems,
  listQuizzes,
  publishQuiz,
  toParentQuiz,
  updateQuestionAnswer,
  updateQuestionPoints,
  updateQuizDetails,
  updateQuizSettings,
} from "./quizzes.ts";

export type RouteHelpers = {
  db: Database;
  requireAccount: (request: FastifyRequest, reply: FastifyReply) => Promise<AccountRow | null>;
  parse: <T>(schema: z.ZodType<T>, value: unknown, reply: FastifyReply) => Promise<T | null>;
};

const quizParamsSchema = z.object({ quizId: z.uuid() });
const questionParamsSchema = z.object({ quizId: z.uuid(), questionId: z.string().min(1) });
const profileParamsSchema = z.object({ quizId: z.uuid(), profileId: z.uuid() });
const markParamsSchema = z.object({ quizId: z.uuid(), attemptId: z.uuid(), questionId: z.string().min(1) });

const QUIZ_NOT_FOUND = { error: "not_found", message: "No quiz with that id in this account" };

export function registerQuizRoutes(app: FastifyInstance, { db, requireAccount, parse }: RouteHelpers) {
  async function requireOwnQuiz(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<{ account: AccountRow; quiz: QuizRow } | null> {
    const account = await requireAccount(request, reply);
    if (!account) return null;
    const params = quizParamsSchema.safeParse(request.params);
    const quiz = params.success ? await findQuiz(db, account.id, params.data.quizId) : null;
    if (!quiz) {
      await reply.code(404).send(QUIZ_NOT_FOUND);
      return null;
    }
    return { account, quiz };
  }

  async function requireQuiz(request: FastifyRequest, reply: FastifyReply): Promise<QuizRow | null> {
    return (await requireOwnQuiz(request, reply))?.quiz ?? null;
  }

  async function quizResponse(quizId: string, accountId: string) {
    const quiz = await findQuiz(db, accountId, quizId);
    if (!quiz) throw new Error(`Quiz ${quizId} disappeared`);
    return parentQuizResponseSchema.parse({ quiz: await toParentQuiz(db, quiz) });
  }

  app.get("/quizzes", async (request, reply) => {
    const account = await requireAccount(request, reply);
    if (!account) return reply;
    return quizListResponseSchema.parse({ quizzes: await listQuizzes(db, account.id) });
  });

  app.post("/quizzes/import", async (request, reply) => {
    const account = await requireAccount(request, reply);
    if (!account) return reply;
    if (!account.isAppOwner) {
      return reply.code(403).send({ error: "forbidden", message: "Only the app owner can import quizzes" });
    }
    const sources = sourcesFromAssessments(
      z
        .object({ sourceAssessments: z.array(z.object({ sourceId: z.string() })) })
        .catch({ sourceAssessments: [] })
        .parse(request.body),
    );
    const schema = extractionResponseSchema({ sources, maxQuestions: await getMaxQuestionsPerQuiz(db) });
    const result = schema.safeParse(request.body);
    if (!result.success) {
      return reply.code(400).send({
        error: "invalid_quiz",
        message: "This isn't a valid quiz extraction",
        problems: result.error.issues.map((issue) =>
          issue.path.length > 0 ? `${issue.path.join(".")}: ${issue.message}` : issue.message,
        ),
      });
    }
    const problems = importProblems(result.data);
    if (problems.length > 0) {
      return reply.code(400).send({ error: "cannot_import", message: "This quiz can't be imported yet", problems });
    }
    const quizId = await createQuizFromImport(db, account, result.data);
    return reply.code(201).send(await quizResponse(quizId, account.id));
  });

  app.get("/quizzes/:quizId", async (request, reply) => {
    const quiz = await requireQuiz(request, reply);
    if (!quiz) return reply;
    return parentQuizResponseSchema.parse({ quiz: await toParentQuiz(db, quiz) });
  });

  app.get("/quizzes/:quizId/preview", async (request, reply) => {
    const found = await requireOwnQuiz(request, reply);
    if (!found) return reply;
    const { account, quiz } = found;
    return toAnswerFreeView(
      {
        quizId: quiz.id,
        quizVersion: quiz.quizVersion,
        title: quiz.title,
        showQuestionPoints: quiz.showQuestionPoints ?? account.showQuestionPoints,
        durationMinutes: quiz.durationMinutes,
        timeLimit: quiz.timeLimit,
        contexts: quiz.contexts,
        questions: quiz.questions,
      },
      (image) => `/quiz-images/${image.imageId}`,
    );
  });

  app.put("/quizzes/:quizId/details", async (request, reply) => {
    const quiz = await requireQuiz(request, reply);
    if (!quiz) return reply;
    const details = await parse(quizDetailsInputSchema, request.body, reply);
    if (!details) return reply;
    await updateQuizDetails(db, quiz, details);
    return quizResponse(quiz.id, quiz.accountId ?? "");
  });

  app.put("/quizzes/:quizId/settings", async (request, reply) => {
    const quiz = await requireQuiz(request, reply);
    if (!quiz) return reply;
    const settings = await parse(quizSettingsSchema, request.body, reply);
    if (!settings) return reply;
    await updateQuizSettings(db, quiz, settings);
    return quizResponse(quiz.id, quiz.accountId ?? "");
  });

  app.put("/quizzes/:quizId/questions/:questionId/points", async (request, reply) => {
    const quiz = await requireQuiz(request, reply);
    if (!quiz) return reply;
    const { questionId } = questionParamsSchema.parse(request.params);
    const input = await parse(questionPointsInputSchema, request.body, reply);
    if (!input) return reply;
    const change = await updateQuestionPoints(db, quiz, questionId, input);
    if (!change.ok) return reply.code(change.status).send({ error: change.error, message: change.message });
    return quizResponse(quiz.id, quiz.accountId ?? "");
  });

  app.put("/quizzes/:quizId/questions/:questionId/answer", async (request, reply) => {
    const quiz = await requireQuiz(request, reply);
    if (!quiz) return reply;
    const { questionId } = questionParamsSchema.parse(request.params);
    const input = await parse(questionAnswerInputSchema, request.body, reply);
    if (!input) return reply;
    const change = await updateQuestionAnswer(db, quiz, questionId, input);
    if (!change.ok) {
      return reply.code(change.status).send({
        error: change.error,
        message: change.message,
        ...(change.problems ? { problems: change.problems } : {}),
      });
    }
    return quizResponse(quiz.id, quiz.accountId ?? "");
  });

  app.post("/quizzes/:quizId/publish", async (request, reply) => {
    const quiz = await requireQuiz(request, reply);
    if (!quiz) return reply;
    const problems = publishProblems(quiz.questions);
    if (problems.length > 0) {
      return reply
        .code(409)
        .send({ error: "not_ready", message: "Every question needs an answer before publishing", problems });
    }
    await publishQuiz(db, quiz);
    return quizResponse(quiz.id, quiz.accountId ?? "");
  });

  const CHILD_REFUSALS = {
    unknown_profile: [404, { error: "unknown_profile", message: "That child isn't in this account" }],
    not_finished: [409, { error: "not_finished", message: "The child hasn't finished this quiz yet" }],
    taking_it: [409, { error: "taking_it", message: "The child is taking this quiz now" }],
    not_reassigned: [409, { error: "not_reassigned", message: "This quiz isn't waiting to be taken again" }],
  } as const;

  app.put("/quizzes/:quizId/children/:profileId", async (request, reply) => {
    const quiz = await requireQuiz(request, reply);
    if (!quiz) return reply;
    const params = profileParamsSchema.safeParse(request.params);
    if (!params.success) return reply.code(404).send(CHILD_REFUSALS.unknown_profile[1]);
    if (quiz.status !== "published") {
      return reply
        .code(409)
        .send({ error: "not_published", message: "Publish the quiz before assigning it to children" });
    }
    if ((await assignChild(db, quiz, params.data.profileId)) === "unknown_profile") {
      return reply.code(404).send(CHILD_REFUSALS.unknown_profile[1]);
    }
    return quizResponse(quiz.id, quiz.accountId ?? "");
  });

  app.delete("/quizzes/:quizId/children/:profileId", async (request, reply) => {
    const quiz = await requireQuiz(request, reply);
    if (!quiz) return reply;
    const params = profileParamsSchema.safeParse(request.params);
    if (!params.success) return reply.code(404).send(CHILD_REFUSALS.unknown_profile[1]);
    const outcome = await unassignChild(db, quiz, params.data.profileId);
    if (outcome === "unknown_profile") return reply.code(404).send(CHILD_REFUSALS.unknown_profile[1]);
    if (typeof outcome === "object") {
      return reply.code(409).send({
        error: "child_mid_quiz",
        message: `${outcome.taking} has started this quiz and can't be unassigned until it's submitted`,
      });
    }
    return quizResponse(quiz.id, quiz.accountId ?? "");
  });

  app.post("/quizzes/:quizId/children/:profileId/reassign", async (request, reply) => {
    const quiz = await requireQuiz(request, reply);
    if (!quiz) return reply;
    const params = profileParamsSchema.safeParse(request.params);
    if (!params.success) return reply.code(404).send(CHILD_REFUSALS.unknown_profile[1]);
    const outcome = await reassign(db, quiz, params.data.profileId);
    if (outcome !== "reassigned") {
      const [status, body] = CHILD_REFUSALS[outcome];
      return reply.code(status).send(body);
    }
    return quizResponse(quiz.id, quiz.accountId ?? "");
  });

  app.delete("/quizzes/:quizId/children/:profileId/reassign", async (request, reply) => {
    const quiz = await requireQuiz(request, reply);
    if (!quiz) return reply;
    const params = profileParamsSchema.safeParse(request.params);
    if (!params.success) return reply.code(404).send(CHILD_REFUSALS.unknown_profile[1]);
    const outcome = await cancelReassign(db, quiz, params.data.profileId);
    if (outcome !== "cancelled") {
      const [status, body] = CHILD_REFUSALS[outcome];
      return reply.code(status).send(body);
    }
    return quizResponse(quiz.id, quiz.accountId ?? "");
  });

  app.get("/quizzes/:quizId/children/:profileId/attempts", async (request, reply) => {
    const quiz = await requireQuiz(request, reply);
    if (!quiz) return reply;
    const params = profileParamsSchema.safeParse(request.params);
    if (!params.success || !(await ownsChild(db, quiz, params.data.profileId))) {
      return reply.code(404).send(CHILD_REFUSALS.unknown_profile[1]);
    }
    return childResultsResponseSchema.parse(await childResults(db, quiz, params.data.profileId));
  });

  const MARK_REFUSALS = {
    not_found: [404, { error: "not_found", message: "That answer isn't in a submitted attempt on this quiz" }],
    not_yours: [409, { error: "not_yours", message: "This answer is marked automatically or by the AI" }],
    wrong_kind: [400, { error: "wrong_kind", message: "That kind of mark doesn't fit this question" }],
    out_of_range: [400, { error: "out_of_range", message: "Those marks don't fit this question" }],
  } as const;

  app.put("/quizzes/:quizId/attempts/:attemptId/questions/:questionId/mark", async (request, reply) => {
    const quiz = await requireQuiz(request, reply);
    if (!quiz) return reply;
    const params = markParamsSchema.safeParse(request.params);
    if (!params.success) return reply.code(404).send(MARK_REFUSALS.not_found[1]);
    const mark = await parse(markInputSchema, request.body, reply);
    if (!mark) return reply;
    const outcome = await markAnswer(db, quiz, params.data.attemptId, params.data.questionId, mark);
    if (typeof outcome === "string") {
      const [status, body] = MARK_REFUSALS[outcome];
      return reply.code(status).send(body);
    }
    return childResultsResponseSchema.parse(await childResults(db, quiz, outcome.profileId));
  });

  app.delete("/quizzes/:quizId", async (request, reply) => {
    const quiz = await requireQuiz(request, reply);
    if (!quiz) return reply;
    await deleteQuiz(db, quiz);
    return reply.code(204).send();
  });
}
