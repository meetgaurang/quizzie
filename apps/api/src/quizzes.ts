import { randomUUID } from "node:crypto";
import {
  type ExtractionResponse,
  imagesIn,
  type MadeBy,
  type ParentQuiz,
  type QuestionAnswerInput,
  type QuestionPointsInput,
  type QuizAssignmentsInput,
  type QuizContent,
  type QuizDetailsInput,
  type QuizSettings,
  type QuizSummary,
  questionLabel,
  quizContentSchema,
  rubricTotal,
  type SourceAssessment,
  type StoredQuestion,
  type StoredQuestionOf,
  sourceAssessmentSchema,
} from "@quizzie/contract";
import { and, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { z } from "zod";

export { getMaxQuestionsPerQuiz } from "./app-settings.ts";

import { attemptsInProgress, withVersionKept } from "./attempts.ts";
import type { Database } from "./db/client.ts";
import {
  type AccountRow,
  aiCalls,
  attempts,
  childProfiles,
  extractionJobs,
  type QuizRow,
  quizAssignments,
  quizzes,
} from "./db/schema.ts";

export function importProblems(response: ExtractionResponse): string[] {
  const problems: string[] = [];
  if (response.status === "insufficient_content") {
    problems.push(`The extraction found nothing to import: ${response.reason ?? "no reason given"}`);
  }
  for (const context of response.contexts) {
    if (imagesIn(context).length > 0) problems.push(`Context ${context.id} has an image`);
  }
  for (const q of response.questions) {
    const images = imagesIn(q);
    if (images.length > 0) {
      const where = images.map((found) => found.where).join(", ");
      problems.push(`${questionLabel(response.questions, q.id)} has images (${where})`);
    }
  }
  if (problems.length > 0 && response.status === "ok") {
    problems.push(
      "Images can't be imported yet. They arrive with file uploads; remove these questions to import the rest.",
    );
  }
  return problems;
}

export function toQuizContent(response: ExtractionResponse): QuizContent {
  return quizContentSchema.parse({
    contexts: response.contexts,
    questions: response.questions.map((q) => ({
      ...q,
      fromAiQuestionId: q.id,
      points: q.type === "descriptive" ? (q.rubric ? rubricTotal(q.rubric) : null) : 1,
      editedAfterDraft: false,
    })),
  });
}

export function withoutPictures(response: ExtractionResponse): { response: ExtractionResponse; notes: string[] } {
  const contextsWithPictures = new Set(
    response.contexts.filter((context) => imagesIn(context).length > 0).map((context) => context.id),
  );
  const leftOut = response.questions.filter(
    (q) => imagesIn(q).length > 0 || (q.contextId !== null && contextsWithPictures.has(q.contextId)),
  );
  if (leftOut.length === 0) return { response, notes: [] };
  const questions = response.questions.filter((q) => !leftOut.includes(q));
  const usedContexts = new Set(questions.map((q) => q.contextId));
  const names = leftOut.map((q) => questionLabel(response.questions, q.id));
  const notes = [
    `${names.join(", ")} ${leftOut.length === 1 ? "has a picture, so it was" : "have pictures, so they were"} left out. Pictures in quizzes come in a later step.`,
  ];
  return {
    response: { ...response, questions, contexts: response.contexts.filter((context) => usedContexts.has(context.id)) },
    notes,
  };
}

export async function createQuizFromImport(
  db: Database,
  account: AccountRow,
  response: ExtractionResponse,
): Promise<string> {
  return db.transaction(async (tx) => {
    const quizId = await insertQuiz(tx, account, response);
    await tx.insert(aiCalls).values({
      runId: randomUUID(),
      origin: "import",
      kind: "extraction",
      accountId: account.id,
      quizId,
      status: "succeeded",
      response,
    });
    return quizId;
  });
}

export async function createQuizFromExtraction(
  db: Database,
  account: AccountRow,
  response: ExtractionResponse,
  runId: string,
): Promise<string> {
  return db.transaction(async (tx) => {
    const quizId = await insertQuiz(tx, account, response);
    await tx.update(aiCalls).set({ quizId }).where(eq(aiCalls.runId, runId));
    return quizId;
  });
}

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

async function insertQuiz(tx: Transaction, account: AccountRow, response: ExtractionResponse): Promise<string> {
  const content = toQuizContent(response);
  const [quiz] = await tx
    .insert(quizzes)
    .values({
      ownerKind: "account",
      accountId: account.id,
      title: response.title,
      level: response.level,
      durationMinutes: response.duration?.minutes ?? null,
      timeLimit: response.duration ? "not_enforced" : "none",
      shortAnswerEvaluation: account.shortAnswerEvaluationDefault,
      descriptiveEvaluation: account.descriptiveEvaluationDefault,
      contexts: content.contexts,
      questions: content.questions,
    })
    .returning({ id: quizzes.id });
  if (!quiz) throw new Error("Quiz insert returned nothing");
  return quiz.id;
}

function ownQuiz(accountId: string, quizId: string) {
  return and(eq(quizzes.id, quizId), eq(quizzes.ownerKind, "account"), eq(quizzes.accountId, accountId));
}

export async function findQuiz(db: Database, accountId: string, quizId: string): Promise<QuizRow | null> {
  const [quiz] = await db.select().from(quizzes).where(ownQuiz(accountId, quizId));
  return quiz ?? null;
}

async function assignedProfileIds(db: Database, quizIds: string[]): Promise<Map<string, string[]>> {
  const byQuiz = new Map<string, string[]>();
  if (quizIds.length === 0) return byQuiz;
  const rows = await db
    .select({ quizId: quizAssignments.quizId, profileId: quizAssignments.profileId })
    .from(quizAssignments)
    .where(inArray(quizAssignments.quizId, quizIds))
    .orderBy(quizAssignments.createdAt);
  for (const row of rows) byQuiz.set(row.quizId, [...(byQuiz.get(row.quizId) ?? []), row.profileId]);
  return byQuiz;
}

const storedSourcesSchema = z.object({ sourceAssessments: z.array(sourceAssessmentSchema) });

const succeededExtraction = and(eq(aiCalls.kind, "extraction"), eq(aiCalls.status, "succeeded"));

function toMadeBy(call: { provider: string | null; model: string | null; promptVersion: string | null } | undefined) {
  return call?.provider && call.model && call.promptVersion
    ? { provider: call.provider, model: call.model, promptVersion: call.promptVersion }
    : null;
}

async function madeByQuizzes(db: Database, quizIds: string[]): Promise<Map<string, MadeBy>> {
  const byQuiz = new Map<string, MadeBy>();
  if (quizIds.length === 0) return byQuiz;
  const rows = await db
    .selectDistinctOn([aiCalls.quizId], {
      quizId: aiCalls.quizId,
      provider: aiCalls.provider,
      model: aiCalls.model,
      promptVersion: aiCalls.promptVersion,
    })
    .from(aiCalls)
    .where(and(inArray(aiCalls.quizId, quizIds), succeededExtraction))
    .orderBy(aiCalls.quizId, desc(aiCalls.createdAt));
  for (const row of rows) {
    const madeBy = toMadeBy(row);
    if (row.quizId && madeBy) byQuiz.set(row.quizId, madeBy);
  }
  return byQuiz;
}

async function extractionDetails(
  db: Database,
  quizId: string,
): Promise<{ sources: SourceAssessment[]; madeBy: MadeBy | null; notes: string[] }> {
  const [[latest], [job]] = await Promise.all([
    db
      .select({
        response: aiCalls.response,
        provider: aiCalls.provider,
        model: aiCalls.model,
        promptVersion: aiCalls.promptVersion,
      })
      .from(aiCalls)
      .where(and(eq(aiCalls.quizId, quizId), succeededExtraction))
      .orderBy(desc(aiCalls.createdAt))
      .limit(1),
    db
      .select({ notes: extractionJobs.notes })
      .from(extractionJobs)
      .where(eq(extractionJobs.quizId, quizId))
      .orderBy(desc(extractionJobs.createdAt))
      .limit(1),
  ]);
  const parsed = storedSourcesSchema.safeParse(latest?.response);
  return {
    sources: parsed.success ? parsed.data.sourceAssessments : [],
    madeBy: toMadeBy(latest),
    notes: job?.notes ?? [],
  };
}

export async function toParentQuiz(db: Database, quiz: QuizRow): Promise<ParentQuiz> {
  const [assignments, extraction, inProgress] = await Promise.all([
    assignedProfileIds(db, [quiz.id]),
    extractionDetails(db, quiz.id),
    attemptsInProgress(db, quiz.id),
  ]);
  return {
    quizId: quiz.id,
    quizVersion: quiz.quizVersion,
    status: quiz.status,
    title: quiz.title,
    level: quiz.level,
    durationMinutes: quiz.durationMinutes,
    timeLimit: quiz.timeLimit,
    owner: quiz.accountId ? { kind: "account", accountId: quiz.accountId } : { kind: "app" },
    copiedFrom:
      quiz.copiedFromQuizId && quiz.copiedFromQuizVersion
        ? { quizId: quiz.copiedFromQuizId, quizVersion: quiz.copiedFromQuizVersion }
        : null,
    settings: {
      resultVisibility: quiz.resultVisibility,
      shortAnswerEvaluation: quiz.shortAnswerEvaluation,
      descriptiveEvaluation: quiz.descriptiveEvaluation,
      allowAnswerUpload: quiz.allowAnswerUpload,
      showQuestionPoints: quiz.showQuestionPoints,
    },
    assignedProfileIds: assignments.get(quiz.id) ?? [],
    attemptsInProgress: inProgress,
    contexts: quiz.contexts,
    questions: quiz.questions,
    sources: extraction.sources,
    extractionNotes: extraction.notes,
    madeBy: extraction.madeBy,
    createdAt: quiz.createdAt.toISOString(),
    updatedAt: quiz.updatedAt.toISOString(),
  };
}

export async function listQuizzes(db: Database, accountId: string): Promise<QuizSummary[]> {
  const rows = await db
    .select()
    .from(quizzes)
    .where(and(eq(quizzes.ownerKind, "account"), eq(quizzes.accountId, accountId)))
    .orderBy(desc(quizzes.updatedAt));
  const quizIds = rows.map((row) => row.id);
  const [assignments, madeBy] = await Promise.all([assignedProfileIds(db, quizIds), madeByQuizzes(db, quizIds)]);
  return rows.map((quiz) => ({
    quizId: quiz.id,
    quizVersion: quiz.quizVersion,
    status: quiz.status,
    title: quiz.title,
    level: quiz.level,
    questionCount: quiz.questions.length,
    unansweredCount: quiz.questions.filter((q) => q.answerBasis === "none").length,
    assignedProfileIds: assignments.get(quiz.id) ?? [],
    madeBy: madeBy.get(quiz.id) ?? null,
    updatedAt: quiz.updatedAt.toISOString(),
  }));
}

const nextVersion = sql`${quizzes.quizVersion} + 1`;

export async function updateQuizDetails(db: Database, quiz: QuizRow, details: QuizDetailsInput) {
  await withVersionKept(db, quiz.id, (tx) =>
    tx
      .update(quizzes)
      .set({
        title: details.title,
        level: details.level,
        durationMinutes: details.durationMinutes,
        timeLimit: details.timeLimit,
        quizVersion: nextVersion,
      })
      .where(eq(quizzes.id, quiz.id)),
  );
}

export async function updateQuizSettings(db: Database, quiz: QuizRow, settings: QuizSettings) {
  const markingChanged =
    settings.shortAnswerEvaluation !== quiz.shortAnswerEvaluation ||
    settings.descriptiveEvaluation !== quiz.descriptiveEvaluation;
  if (!markingChanged) {
    await db.update(quizzes).set(settings).where(eq(quizzes.id, quiz.id));
    return;
  }
  await withVersionKept(db, quiz.id, (tx) =>
    tx
      .update(quizzes)
      .set({ ...settings, quizVersion: nextVersion })
      .where(eq(quizzes.id, quiz.id)),
  );
}

export type PointsChange = { ok: true } | { ok: false; status: 400 | 404; error: string; message: string };

export async function updateQuestionPoints(
  db: Database,
  quiz: QuizRow,
  questionId: string,
  { points }: QuestionPointsInput,
): Promise<PointsChange> {
  const question = quiz.questions.find((q) => q.id === questionId);
  if (!question)
    return { ok: false, status: 404, error: "not_found", message: "No question with that id in this quiz" };
  if (question.type === "descriptive") {
    return {
      ok: false,
      status: 400,
      error: "points_from_rubric",
      message: "A written question's points are its rubric total; change the rubric to change them",
    };
  }
  if (question.points === points) return { ok: true };

  const questions = quizContentSchema.parse({
    contexts: quiz.contexts,
    questions: quiz.questions.map((q) => (q.id === questionId ? ({ ...q, points } as StoredQuestion) : q)),
  }).questions;
  await withVersionKept(db, quiz.id, (tx) =>
    tx.update(quizzes).set({ questions, quizVersion: nextVersion }).where(eq(quizzes.id, quiz.id)),
  );
  return { ok: true };
}

function withBlankAnswers(
  q: StoredQuestionOf<"fill_in_blanks">,
  blanks: { id: string; acceptedAnswers: string[] }[],
): StoredQuestion | string {
  const given = new Map(blanks.map((blank) => [blank.id, blank.acceptedAnswers]));
  if (
    given.size !== blanks.length ||
    given.size !== q.blanks.length ||
    q.blanks.some((blank) => !given.has(blank.id))
  ) {
    return "Give accepted answers for every blank, and only those blanks";
  }
  return { ...q, blanks: q.blanks.map((blank) => ({ ...blank, acceptedAnswers: given.get(blank.id) ?? null })) };
}

function withAnswer(q: StoredQuestion, input: QuestionAnswerInput): StoredQuestion | string {
  if (q.type !== input.type) return `${q.type} question can't take a ${input.type} answer`;
  switch (input.type) {
    case "single_choice":
      return { ...q, correctOptionId: input.correctOptionId } as StoredQuestion;
    case "multi_select":
      return { ...q, correctOptionIds: input.correctOptionIds } as StoredQuestion;
    case "true_false":
      return { ...q, correctAnswer: input.correctAnswer } as StoredQuestion;
    case "short_answer":
      return { ...q, acceptedAnswers: input.acceptedAnswers } as StoredQuestion;
    case "matching":
      return { ...q, correctPairs: input.correctPairs } as StoredQuestion;
    case "ordering":
      return { ...q, correctOrder: input.correctOrder } as StoredQuestion;
    case "fill_in_blanks":
      return withBlankAnswers(q as StoredQuestionOf<"fill_in_blanks">, input.blanks);
    case "descriptive":
      return {
        ...q,
        rubric: input.rubric,
        modelAnswer: input.modelAnswer,
        points: rubricTotal(input.rubric),
      } as StoredQuestion;
  }
}

export type AnswerChange =
  | { ok: true }
  | { ok: false; status: 400 | 404; error: string; message: string; problems?: string[] };

export async function updateQuestionAnswer(
  db: Database,
  quiz: QuizRow,
  questionId: string,
  input: QuestionAnswerInput,
): Promise<AnswerChange> {
  const question = quiz.questions.find((q) => q.id === questionId);
  if (!question)
    return { ok: false, status: 404, error: "not_found", message: "No question with that id in this quiz" };
  const answered = withAnswer(question, input);
  if (typeof answered === "string") {
    return {
      ok: false,
      status: 400,
      error: "invalid_answer",
      message: "That answer doesn't fit the question",
      problems: [answered],
    };
  }
  if (JSON.stringify(answered) === JSON.stringify(question)) return { ok: true };

  const updated = {
    ...answered,
    answerBasis: "manual_entry",
    editedAfterDraft: question.editedAfterDraft || question.answerBasis !== "none",
  } as StoredQuestion;
  const checked = quizContentSchema.safeParse({
    contexts: quiz.contexts,
    questions: quiz.questions.map((q) => (q.id === questionId ? updated : q)),
  });
  if (!checked.success) {
    const label = questionLabel(quiz.questions, questionId);
    return {
      ok: false,
      status: 400,
      error: "invalid_answer",
      message: "That answer doesn't fit the question",
      problems: checked.error.issues.map((issue) => issue.message.replace(`Question ${questionId}:`, `${label}:`)),
    };
  }
  await withVersionKept(db, quiz.id, (tx) =>
    tx
      .update(quizzes)
      .set({ questions: checked.data.questions, quizVersion: nextVersion })
      .where(eq(quizzes.id, quiz.id)),
  );
  return { ok: true };
}

export async function publishQuiz(db: Database, quiz: QuizRow) {
  await db.update(quizzes).set({ status: "published" }).where(eq(quizzes.id, quiz.id));
}

export async function setAssignments(
  db: Database,
  quiz: QuizRow,
  input: QuizAssignmentsInput,
): Promise<"saved" | "unknown_profile" | { midQuiz: string[] }> {
  return db.transaction(async (tx) => {
    await tx.select({ id: quizzes.id }).from(quizzes).where(eq(quizzes.id, quiz.id)).for("update");
    const midQuiz = await tx
      .select({ name: childProfiles.name })
      .from(attempts)
      .innerJoin(childProfiles, eq(childProfiles.id, attempts.profileId))
      .where(
        and(
          eq(attempts.quizId, quiz.id),
          eq(attempts.status, "in_progress"),
          input.profileIds.length > 0 ? notInArray(attempts.profileId, input.profileIds) : undefined,
        ),
      );
    if (midQuiz.length > 0) return { midQuiz: midQuiz.map((row) => row.name) };
    if (input.profileIds.length > 0) {
      const owned = await tx
        .select({ id: childProfiles.id })
        .from(childProfiles)
        .where(and(eq(childProfiles.accountId, quiz.accountId ?? ""), inArray(childProfiles.id, input.profileIds)));
      if (owned.length !== input.profileIds.length) return "unknown_profile";
    }
    await tx
      .delete(quizAssignments)
      .where(
        input.profileIds.length > 0
          ? and(eq(quizAssignments.quizId, quiz.id), notInArray(quizAssignments.profileId, input.profileIds))
          : eq(quizAssignments.quizId, quiz.id),
      );
    if (input.profileIds.length > 0) {
      await tx
        .insert(quizAssignments)
        .values(input.profileIds.map((profileId) => ({ quizId: quiz.id, profileId })))
        .onConflictDoNothing();
    }
    return "saved";
  });
}

export async function deleteQuiz(db: Database, quiz: QuizRow) {
  await db.delete(quizzes).where(eq(quizzes.id, quiz.id));
}
