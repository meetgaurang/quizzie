import {
  type DescriptiveEvaluation,
  EVALUATIONS_BY_TYPE,
  type ExtractionResponse,
  imagesIn,
  type ParentQuiz,
  type QuestionGradingInput,
  type QuestionType,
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
  sourceAssessmentSchema,
} from "@quizzie/contract";
import { and, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "./db/client.ts";
import {
  type AccountRow,
  aiResponses,
  appSettings,
  childProfiles,
  type QuizRow,
  quizAssignments,
  quizzes,
} from "./db/schema.ts";

export const IMPORTED_MODEL = "imported";

export async function getMaxQuestionsPerQuiz(db: Database): Promise<number> {
  await db.insert(appSettings).values({ id: 1 }).onConflictDoNothing();
  const [settings] = await db.select().from(appSettings).where(eq(appSettings.id, 1));
  if (!settings) throw new Error("App settings row is missing");
  return settings.maxQuestionsPerQuiz;
}

function defaultEvaluation(type: QuestionType, descriptiveDefault: DescriptiveEvaluation) {
  if (type === "descriptive") return descriptiveDefault;
  return EVALUATIONS_BY_TYPE[type][0] ?? "automatic";
}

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

export function toQuizContent(response: ExtractionResponse, descriptiveDefault: DescriptiveEvaluation): QuizContent {
  return quizContentSchema.parse({
    contexts: response.contexts,
    questions: response.questions.map((q) => ({
      ...q,
      fromAiQuestionId: q.id,
      evaluation: defaultEvaluation(q.type, descriptiveDefault),
      points: q.type === "descriptive" ? (q.rubric ? rubricTotal(q.rubric) : null) : 1,
      editedAfterDraft: false,
    })),
  });
}

export async function createQuizFromImport(
  db: Database,
  account: AccountRow,
  response: ExtractionResponse,
): Promise<string> {
  const content = toQuizContent(response, account.descriptiveEvaluationDefault);
  return db.transaction(async (tx) => {
    const [quiz] = await tx
      .insert(quizzes)
      .values({
        ownerKind: "account",
        accountId: account.id,
        title: response.title,
        level: response.level,
        contexts: content.contexts,
        questions: content.questions,
      })
      .returning({ id: quizzes.id });
    if (!quiz) throw new Error("Quiz insert returned nothing");
    await tx.insert(aiResponses).values({
      quizId: quiz.id,
      kind: "extraction",
      model: IMPORTED_MODEL,
      response,
      succeeded: true,
    });
    return quiz.id;
  });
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

async function extractionSources(db: Database, quizId: string): Promise<SourceAssessment[]> {
  const [latest] = await db
    .select({ response: aiResponses.response })
    .from(aiResponses)
    .where(and(eq(aiResponses.quizId, quizId), eq(aiResponses.kind, "extraction"), eq(aiResponses.succeeded, true)))
    .orderBy(desc(aiResponses.createdAt))
    .limit(1);
  const parsed = storedSourcesSchema.safeParse(latest?.response);
  return parsed.success ? parsed.data.sourceAssessments : [];
}

export async function toParentQuiz(db: Database, quiz: QuizRow): Promise<ParentQuiz> {
  const [assignments, sources] = await Promise.all([assignedProfileIds(db, [quiz.id]), extractionSources(db, quiz.id)]);
  return {
    quizId: quiz.id,
    quizVersion: quiz.quizVersion,
    status: quiz.status,
    title: quiz.title,
    level: quiz.level,
    owner: quiz.accountId ? { kind: "account", accountId: quiz.accountId } : { kind: "app" },
    copiedFrom:
      quiz.copiedFromQuizId && quiz.copiedFromQuizVersion
        ? { quizId: quiz.copiedFromQuizId, quizVersion: quiz.copiedFromQuizVersion }
        : null,
    settings: {
      resultVisibility: quiz.resultVisibility,
      descriptiveEvaluationDefault: quiz.descriptiveEvaluationDefault,
      allowAnswerUpload: quiz.allowAnswerUpload,
    },
    assignedProfileIds: assignments.get(quiz.id) ?? [],
    contexts: quiz.contexts,
    questions: quiz.questions,
    sources,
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
  const assignments = await assignedProfileIds(
    db,
    rows.map((row) => row.id),
  );
  return rows.map((quiz) => ({
    quizId: quiz.id,
    quizVersion: quiz.quizVersion,
    status: quiz.status,
    title: quiz.title,
    level: quiz.level,
    questionCount: quiz.questions.length,
    unansweredCount: quiz.questions.filter((q) => q.answerBasis === "none").length,
    assignedProfileIds: assignments.get(quiz.id) ?? [],
    updatedAt: quiz.updatedAt.toISOString(),
  }));
}

const nextVersion = sql`${quizzes.quizVersion} + 1`;

export async function updateQuizDetails(db: Database, quiz: QuizRow, details: QuizDetailsInput) {
  await db
    .update(quizzes)
    .set({ title: details.title, level: details.level, quizVersion: nextVersion })
    .where(eq(quizzes.id, quiz.id));
}

export async function updateQuizSettings(db: Database, quiz: QuizRow, settings: QuizSettings) {
  await db.update(quizzes).set(settings).where(eq(quizzes.id, quiz.id));
}

export type GradingChange = { ok: true } | { ok: false; status: 400 | 404; error: string; message: string };

export async function updateQuestionGrading(
  db: Database,
  quiz: QuizRow,
  questionId: string,
  grading: QuestionGradingInput,
): Promise<GradingChange> {
  const question = quiz.questions.find((q) => q.id === questionId);
  if (!question)
    return { ok: false, status: 404, error: "not_found", message: "No question with that id in this quiz" };
  if (!EVALUATIONS_BY_TYPE[question.type].includes(grading.evaluation)) {
    return {
      ok: false,
      status: 400,
      error: "invalid_evaluation",
      message: `A ${question.type} question can't use ${grading.evaluation}`,
    };
  }
  if (question.type === "descriptive" && grading.points !== null) {
    return {
      ok: false,
      status: 400,
      error: "points_from_rubric",
      message: "A written question's points are its rubric total; change the rubric to change them",
    };
  }
  if (question.type !== "descriptive" && grading.points === null) {
    return { ok: false, status: 400, error: "points_required", message: "Give the question its points" };
  }
  const points = question.type === "descriptive" ? question.points : grading.points;
  if (question.evaluation === grading.evaluation && question.points === points) return { ok: true };

  const questions = quizContentSchema.parse({
    contexts: quiz.contexts,
    questions: quiz.questions.map((q) =>
      q.id === questionId ? ({ ...q, evaluation: grading.evaluation, points } as StoredQuestion) : q,
    ),
  }).questions;
  await db.update(quizzes).set({ questions, quizVersion: nextVersion }).where(eq(quizzes.id, quiz.id));
  return { ok: true };
}

export async function publishQuiz(db: Database, quiz: QuizRow) {
  await db.update(quizzes).set({ status: "published" }).where(eq(quizzes.id, quiz.id));
}

export async function setAssignments(
  db: Database,
  quiz: QuizRow,
  input: QuizAssignmentsInput,
): Promise<"saved" | "unknown_profile"> {
  return db.transaction(async (tx) => {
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
