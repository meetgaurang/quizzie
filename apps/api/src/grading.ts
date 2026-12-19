import {
  type AiGrade,
  CONTRACT_VERSION,
  type GradingItem,
  gradingRequestSchema,
  rubricFor,
  type StoredContext,
  type StoredQuestion,
} from "@quizzie/contract";
import { and, eq } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import { gradeAnswers } from "./ai/grading.ts";
import { recordCallsIn } from "./ai/record-calls.ts";
import { getAppSettings } from "./app-settings.ts";
import { versionContent } from "./attempts.ts";
import type { Database } from "./db/client.ts";
import { type AttemptAnswerRow, attemptAnswers, attempts, childProfiles, quizzes } from "./db/schema.ts";
import type { AiService } from "./extraction-jobs.ts";
import { attemptTotals, matchesAccepted, normalizeText } from "./marking.ts";
import { aiMarkOf, pointsForMark } from "./parent-marking.ts";

export type GradingRunner = {
  start(attemptId: string): void;
  resumeWaiting(): Promise<number>;
  idle(): Promise<void>;
};

declare module "fastify" {
  interface FastifyInstance {
    grading: GradingRunner;
  }
}

const DEFAULT_CONCURRENCY = 2;
export const NOT_SET_UP = "AI marking isn't set up, so this is yours to mark.";
const CANT_SEND = "AI couldn't mark this question.";
const UNEXPECTED = "Something went wrong while AI was marking it.";

const couldntMark = (reason: string) => `AI couldn't mark this. ${reason}`;

type Decision =
  | { status: "graded"; grade: Extract<AiGrade, { status: "graded" }> }
  | { status: "failed"; reason: string };

function typedParts(question: StoredQuestion, row: AttemptAnswerRow) {
  const answer = row.answer;
  const given =
    answer?.type === "fill_in_blanks" ? answer.blanks : answer?.type === "diagram_labelling" ? answer.labels : [];
  const parts =
    question.type === "fill_in_blanks" ? question.blanks : question.type === "diagram_labelling" ? question.labels : [];
  return parts.flatMap((part) => {
    const text = given.find((candidate) => candidate.id === part.id)?.text ?? "";
    return normalizeText(text) !== "" && !matchesAccepted(text, part.acceptedAnswers) ? [{ id: part.id, text }] : [];
  });
}

export function gradingItem(
  question: StoredQuestion,
  row: AttemptAnswerRow,
  contexts: StoredContext[],
): GradingItem | null {
  const context = contexts.find((candidate) => candidate.id === question.contextId) ?? null;
  const base = { questionId: question.id, context };
  const answer = row.answer;
  if (question.type === "short_answer" && answer?.type === "short_answer") {
    return { ...base, question, answer: { kind: "text", text: answer.text } };
  }
  if (question.type === "descriptive" && answer?.type === "descriptive" && answer.kind === "text") {
    if (row.maxPoints <= 0) return null;
    return {
      ...base,
      question: { ...question, rubric: rubricFor(question, row.maxPoints) },
      answer: { kind: "text", text: answer.text },
    };
  }
  if (question.type === "fill_in_blanks" || question.type === "diagram_labelling") {
    const parts = typedParts(question, row);
    return parts.length > 0 ? { ...base, question, answer: { kind: "parts", parts } } : null;
  }
  return null;
}

async function applyDecisions(db: Database, attemptId: string, decide: (row: AttemptAnswerRow) => Decision | null) {
  await db.transaction(async (tx) => {
    const [attempt] = await tx
      .select()
      .from(attempts)
      .where(and(eq(attempts.id, attemptId), eq(attempts.status, "submitted")))
      .for("update");
    if (!attempt) return;
    const [quiz] = await tx.select().from(quizzes).where(eq(quizzes.id, attempt.quizId));
    if (!quiz) return;
    const content = await versionContent(tx, quiz, attempt.quizVersion);
    const rows = await tx.select().from(attemptAnswers).where(eq(attemptAnswers.attemptId, attemptId));
    const updated = rows.map((row): AttemptAnswerRow => {
      if (row.gradedBy !== "ai" || row.gradingStatus !== "pending") return row;
      const decision = decide(row);
      if (!decision) return row;
      const toParent = (aiGrade: AiGrade): AttemptAnswerRow => ({ ...row, gradedBy: "parent", aiGrade });
      if (decision.status === "failed") return toParent({ status: "failed", reason: decision.reason });
      const question = content.questions.find((candidate) => candidate.id === row.questionId);
      const { result } = decision.grade;
      const points = question ? pointsForMark(question, row, aiMarkOf(result)) : "not_yours";
      if (typeof points === "string") return toParent({ status: "failed", reason: couldntMark(CANT_SEND) });
      const confirmFirst =
        result.kind === "descriptive" && (content.descriptiveEvaluation !== "ai_auto" || result.needsReview);
      if (confirmFirst) return toParent(decision.grade);
      return { ...row, gradingStatus: "graded", ...points, aiGrade: decision.grade };
    });
    for (const row of updated) {
      const before = rows.find((candidate) => candidate.questionId === row.questionId);
      if (row === before) continue;
      await tx
        .update(attemptAnswers)
        .set({
          gradedBy: row.gradedBy,
          gradingStatus: row.gradingStatus,
          result: row.result,
          pointsAwarded: row.pointsAwarded,
          aiGrade: row.aiGrade,
        })
        .where(and(eq(attemptAnswers.attemptId, attemptId), eq(attemptAnswers.questionId, row.questionId)));
    }
    await tx.update(attempts).set(attemptTotals(updated)).where(eq(attempts.id, attemptId));
  });
}

export function handToParent(db: Database, attemptId: string, reason: string) {
  return applyDecisions(db, attemptId, () => ({ status: "failed", reason }));
}

async function gradeAttempt(db: Database, ai: AiService | null, attemptId: string): Promise<void> {
  const [found] = await db
    .select({ attempt: attempts, quiz: quizzes, accountId: childProfiles.accountId })
    .from(attempts)
    .innerJoin(quizzes, eq(quizzes.id, attempts.quizId))
    .innerJoin(childProfiles, eq(childProfiles.id, attempts.profileId))
    .where(and(eq(attempts.id, attemptId), eq(attempts.status, "submitted")));
  if (!found) return;
  const { attempt, quiz, accountId } = found;
  const waiting = await db
    .select()
    .from(attemptAnswers)
    .where(
      and(
        eq(attemptAnswers.attemptId, attemptId),
        eq(attemptAnswers.gradedBy, "ai"),
        eq(attemptAnswers.gradingStatus, "pending"),
      ),
    );
  if (waiting.length === 0) return;
  const { gradingModel } = await getAppSettings(db);
  if (!ai || !gradingModel) {
    await handToParent(db, attemptId, NOT_SET_UP);
    return;
  }
  const content = await versionContent(db, quiz, attempt.quizVersion);
  const items = waiting.flatMap((row) => {
    const question = content.questions.find((candidate) => candidate.id === row.questionId);
    const item = question ? gradingItem(question, row, content.contexts) : null;
    return item ? [item] : [];
  });
  const outcome =
    items.length > 0
      ? await gradeAnswers(
          {
            provider: ai.provider,
            maxOutputTokens: ai.maxOutputTokens,
            recordCall: recordCallsIn(db, { origin: "submission", kind: "grading", accountId, quizId: quiz.id }),
          },
          {
            model: gradingModel,
            request: gradingRequestSchema.parse({
              contractVersion: CONTRACT_VERSION,
              gradingContext: { level: quiz.level },
              items,
            }),
          },
        )
      : null;
  await applyDecisions(db, attemptId, (row) => {
    const result = outcome?.graded.get(row.questionId);
    if (result) return { status: "graded", grade: { status: "graded", result } };
    const reason = outcome?.failed.get(row.questionId);
    return { status: "failed", reason: couldntMark(reason ?? CANT_SEND) };
  });
}

export function createGradingRunner(
  db: Database,
  ai: AiService | null,
  log: FastifyBaseLogger,
  concurrency = DEFAULT_CONCURRENCY,
): GradingRunner {
  const waiting: string[] = [];
  const active = new Set<string>();
  const running = new Set<Promise<void>>();

  async function run(attemptId: string) {
    try {
      await gradeAttempt(db, ai, attemptId);
    } catch (caught) {
      log.error({ err: caught, attemptId }, "AI marking failed");
      await handToParent(db, attemptId, couldntMark(UNEXPECTED));
    }
  }

  function next() {
    while (running.size < concurrency) {
      const attemptId = waiting.shift();
      if (!attemptId) return;
      const task: Promise<void> = run(attemptId)
        .catch((caught: unknown) => log.error({ err: caught, attemptId }, "Couldn't record AI marking"))
        .finally(() => {
          running.delete(task);
          active.delete(attemptId);
          next();
        });
      running.add(task);
    }
  }

  function start(attemptId: string) {
    if (active.has(attemptId)) return;
    active.add(attemptId);
    waiting.push(attemptId);
    next();
  }

  return {
    start,
    async resumeWaiting() {
      const rows = await db
        .select({ id: attempts.id })
        .from(attempts)
        .where(and(eq(attempts.status, "submitted"), eq(attempts.aiMarking, true)));
      for (const row of rows) start(row.id);
      return rows.length;
    },
    async idle() {
      while (running.size > 0) await Promise.all(running);
    },
  };
}
