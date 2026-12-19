import {
  type AiComment,
  type AiNotes,
  type Answer,
  type ChildResultsResponse,
  type GradingResult,
  type MarkForm,
  type MarkInput,
  type ParentAttempt,
  type ParentMarking,
  type ParentResultRow,
  type QuestionResult,
  rubricFor,
  rubricTotal,
  type StoredQuestion,
} from "@quizzie/contract";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { marksOf, versionContent } from "./attempts.ts";
import type { Database } from "./db/client.ts";
import { type AttemptAnswerRow, attemptAnswers, attempts, childProfiles, type QuizRow } from "./db/schema.ts";
import { attemptTotals, matchesAccepted, resultForShare, roundPoints } from "./marking.ts";
import { answerLines, blankOrder, correctLines, promptText, questionOutcome } from "./result-view.ts";

type Part = { id: string; label: string; acceptedAnswers: string[] | null };

function partsOf(question: StoredQuestion): Part[] | null {
  if (question.type === "fill_in_blanks") {
    return blankOrder(question).flatMap((id, index) => {
      const blank = question.blanks.find((candidate) => candidate.id === id);
      return blank ? [{ id, label: `(${index + 1})`, acceptedAnswers: blank.acceptedAnswers }] : [];
    });
  }
  if (question.type === "diagram_labelling") {
    return question.labels.map((label) => ({
      id: label.id,
      label: label.marker,
      acceptedAnswers: label.acceptedAnswers,
    }));
  }
  return null;
}

function typedParts(answer: Answer | null): Map<string, string> {
  if (answer?.type === "fill_in_blanks") return new Map(answer.blanks.map((part) => [part.id, part.text]));
  if (answer?.type === "diagram_labelling") return new Map(answer.labels.map((part) => [part.id, part.text]));
  return new Map();
}

function markForm(question: StoredQuestion, row: AttemptAnswerRow): MarkForm | null {
  if (question.type === "short_answer") return { kind: "right_or_wrong" };
  if (question.type === "descriptive") return { kind: "rubric", criteria: rubricFor(question, row.maxPoints) };
  const parts = partsOf(question);
  if (!parts) return null;
  const typed = typedParts(row.answer);
  return {
    kind: "parts",
    parts: parts.map((part) => {
      const text = typed.get(part.id)?.trim() ?? "";
      return { id: part.id, label: part.label, text, matched: matchesAccepted(text, part.acceptedAnswers) };
    }),
  };
}

export function aiMarkOf(result: GradingResult): MarkInput {
  if (result.kind === "short_answer") return { kind: "right_or_wrong", right: result.isCorrect };
  if (result.kind === "descriptive") {
    return {
      kind: "rubric",
      criterionPoints: result.criteria.map((criterion) => roundPoints(criterion.pointsAwarded)),
    };
  }
  return { kind: "parts", rightPartIds: result.parts.filter((part) => part.isCorrect).map((part) => part.id) };
}

function aiComments(question: StoredQuestion, result: GradingResult): AiComment[] {
  if (result.kind === "short_answer") return [{ label: null, text: result.reasoning }];
  if (result.kind === "descriptive") {
    return [
      ...result.criteria.map((criterion) => ({ label: criterion.criterion, text: criterion.feedback })),
      { label: "Overall", text: result.overallFeedback },
    ];
  }
  const labels = new Map((partsOf(question) ?? []).map((part) => [part.id, part.label]));
  return result.parts.map((part) => ({ label: labels.get(part.id) ?? part.id, text: part.reasoning }));
}

const CONFIRM_AI_MARK = "This quiz has AI suggest marks for written answers, for you to confirm or change.";

function aiNotes(question: StoredQuestion, row: AttemptAnswerRow): AiNotes | null {
  const grade = row.aiGrade;
  if (!grade) return null;
  const waiting = row.gradingStatus === "pending";
  if (grade.status === "failed") return { mark: null, comments: [], waitingBecause: waiting ? grade.reason : null };
  const { result } = grade;
  const flagged = result.kind === "descriptive" && result.needsReview ? result.reviewReason : null;
  return {
    mark: aiMarkOf(result),
    comments: aiComments(question, result),
    waitingBecause: waiting ? (flagged ?? CONFIRM_AI_MARK) : null,
  };
}

function markingFor(question: StoredQuestion, row: AttemptAnswerRow | undefined): ParentMarking {
  if (!row) return { by: "automatic" };
  if (row.gradedBy === "ai" && row.gradingStatus === "pending") return { by: "ai_marking" };
  const form = row.gradedBy === "ai" || row.gradedBy === "parent" ? markForm(question, row) : null;
  if (!form) return { by: "automatic" };
  const ai = aiNotes(question, row);
  if (row.gradedBy === "ai") return ai?.mark ? { by: "ai", form, mark: ai.mark, ai } : { by: "automatic" };
  return { by: "you", form, mark: row.gradingStatus === "graded" ? row.parentMark : null, ai };
}

export type MarkProblem = "not_yours" | "wrong_kind" | "out_of_range";

export function pointsForMark(
  question: StoredQuestion,
  row: AttemptAnswerRow,
  mark: MarkInput,
): { pointsAwarded: number; result: QuestionResult } | MarkProblem {
  const form = markForm(question, row);
  if (!form) return "not_yours";
  if (form.kind !== mark.kind) return "wrong_kind";
  const share = (value: number) => ({
    pointsAwarded: roundPoints(row.maxPoints * value),
    result: resultForShare(value),
  });
  if (mark.kind === "right_or_wrong") return share(mark.right ? 1 : 0);
  if (mark.kind === "parts" && form.kind === "parts") {
    const markable = new Set(form.parts.filter((part) => !part.matched).map((part) => part.id));
    if (
      mark.rightPartIds.some((id) => !markable.has(id)) ||
      new Set(mark.rightPartIds).size !== mark.rightPartIds.length
    ) {
      return "out_of_range";
    }
    const right = form.parts.filter((part) => part.matched).length + mark.rightPartIds.length;
    return share(right / form.parts.length);
  }
  if (mark.kind === "rubric" && form.kind === "rubric") {
    const { criteria } = form;
    if (
      mark.criterionPoints.length !== criteria.length ||
      mark.criterionPoints.some((points, index) => points > (criteria[index]?.maxPoints ?? 0))
    ) {
      return "out_of_range";
    }
    const total = rubricTotal(criteria);
    return share(total > 0 ? mark.criterionPoints.reduce((sum, points) => sum + points, 0) / total : 0);
  }
  return "wrong_kind";
}

function resultRows(questions: StoredQuestion[], rows: AttemptAnswerRow[]): ParentResultRow[] {
  const byQuestion = new Map(rows.map((row) => [row.questionId, row]));
  return questions.map((question, index) => {
    const row = byQuestion.get(question.id);
    return {
      number: index + 1,
      questionId: question.id,
      maxPoints: row?.maxPoints ?? question.points ?? 0,
      outcome: questionOutcome(question, row),
      prompt: promptText(question),
      yourAnswer: answerLines(question, row?.answer ?? null),
      correctAnswer: correctLines(question),
      marking: markingFor(question, row),
    };
  });
}

export async function childResults(db: Database, quiz: QuizRow, profileId: string): Promise<ChildResultsResponse> {
  const submitted = await db
    .select()
    .from(attempts)
    .where(and(eq(attempts.quizId, quiz.id), eq(attempts.profileId, profileId), eq(attempts.status, "submitted")))
    .orderBy(desc(attempts.attemptNumber));
  const answers = submitted.length
    ? await db
        .select()
        .from(attemptAnswers)
        .where(
          inArray(
            attemptAnswers.attemptId,
            submitted.map((attempt) => attempt.id),
          ),
        )
    : [];
  const answersByAttempt = Map.groupBy(answers, (row) => row.attemptId);
  const views = await Promise.all(
    submitted.map(async (attempt): Promise<ParentAttempt | null> => {
      if (!attempt.submittedAt) return null;
      const content = await versionContent(db, quiz, attempt.quizVersion);
      const rows = answersByAttempt.get(attempt.id) ?? [];
      return {
        attemptId: attempt.id,
        attemptNumber: attempt.attemptNumber,
        startedAt: attempt.startedAt.toISOString(),
        submittedAt: attempt.submittedAt.toISOString(),
        marks: marksOf(attempt),
        toMark: rows.filter((row) => row.gradedBy === "parent" && row.gradingStatus === "pending").length,
        questions: resultRows(content.questions, rows),
      };
    }),
  );
  return { attempts: views.filter((view) => view !== null) };
}

export async function ownsChild(db: Database, quiz: QuizRow, profileId: string): Promise<boolean> {
  const [owned] = await db
    .select({ id: childProfiles.id })
    .from(childProfiles)
    .where(and(eq(childProfiles.id, profileId), eq(childProfiles.accountId, quiz.accountId ?? "")));
  return Boolean(owned);
}

export type MarkOutcome = { profileId: string } | "not_found" | MarkProblem;

export async function markAnswer(
  db: Database,
  quiz: QuizRow,
  attemptId: string,
  questionId: string,
  mark: MarkInput,
): Promise<MarkOutcome> {
  return db.transaction(async (tx) => {
    const [attempt] = await tx
      .select()
      .from(attempts)
      .where(and(eq(attempts.id, attemptId), eq(attempts.quizId, quiz.id), eq(attempts.status, "submitted")))
      .for("update");
    if (!attempt) return "not_found";
    const rows = await tx.select().from(attemptAnswers).where(eq(attemptAnswers.attemptId, attempt.id));
    const row = rows.find((candidate) => candidate.questionId === questionId);
    const content = await versionContent(tx, quiz, attempt.quizVersion);
    const question = content.questions.find((candidate) => candidate.id === questionId);
    if (!row || !question) return "not_found";
    const changingAiMark = row.gradedBy === "ai" && row.gradingStatus === "graded";
    if (row.gradedBy !== "parent" && !changingAiMark) return "not_yours";
    const points = pointsForMark(question, row, mark);
    if (typeof points === "string") return points;
    await tx
      .update(attemptAnswers)
      .set({ gradedBy: "parent", gradingStatus: "graded", ...points, parentMark: mark })
      .where(and(eq(attemptAnswers.attemptId, attempt.id), eq(attemptAnswers.questionId, questionId)));
    const totals = attemptTotals(
      rows.map((candidate) =>
        candidate.questionId === questionId
          ? { ...candidate, gradedBy: "parent" as const, gradingStatus: "graded" as const, ...points }
          : candidate,
      ),
    );
    await tx.update(attempts).set(totals).where(eq(attempts.id, attempt.id));
    return { profileId: attempt.profileId };
  });
}

export async function answersToMark(db: Database, quizIds: string[]): Promise<Map<string, Map<string, number>>> {
  if (quizIds.length === 0) return new Map();
  const rows = await db
    .select({ quizId: attempts.quizId, profileId: attempts.profileId, count: sql<number>`count(*)::int` })
    .from(attemptAnswers)
    .innerJoin(attempts, eq(attempts.id, attemptAnswers.attemptId))
    .where(
      and(
        inArray(attempts.quizId, quizIds),
        eq(attempts.status, "submitted"),
        eq(attemptAnswers.gradedBy, "parent"),
        eq(attemptAnswers.gradingStatus, "pending"),
      ),
    )
    .groupBy(attempts.quizId, attempts.profileId)
    .orderBy(asc(attempts.profileId));
  const byQuiz = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const counts = byQuiz.get(row.quizId) ?? new Map<string, number>();
    counts.set(row.profileId, row.count);
    byQuiz.set(row.quizId, counts);
  }
  return byQuiz;
}
