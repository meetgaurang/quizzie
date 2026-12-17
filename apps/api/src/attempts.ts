import {
  type AnswerFreeView,
  type AttemptInProgressNotice,
  type AttemptState,
  type ChildQuizSummary,
  type ResultView,
  type ResultVisibility,
  type Submission,
  toAnswerFreeView,
} from "@quizzie/contract";
import { and, asc, eq } from "drizzle-orm";
import type { Database } from "./db/client.ts";
import {
  type AttemptRow,
  accounts,
  attemptAnswers,
  attempts,
  type ChildProfileRow,
  childProfiles,
  type QuizRow,
  quizAssignments,
  quizVersions,
  quizzes,
} from "./db/schema.ts";
import { attemptTotals, markQuestion, submissionProblems } from "./marking.ts";
import { buildResultView } from "./result-view.ts";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

type VersionContent = Pick<
  QuizRow,
  | "quizVersion"
  | "title"
  | "durationMinutes"
  | "timeLimit"
  | "shortAnswerEvaluation"
  | "descriptiveEvaluation"
  | "showQuestionPoints"
  | "contexts"
  | "questions"
>;

export async function withVersionKept(db: Database, quizId: string, edit: (tx: Transaction) => Promise<unknown>) {
  await db.transaction(async (tx) => {
    const [quiz] = await tx.select().from(quizzes).where(eq(quizzes.id, quizId)).for("update");
    if (!quiz) return;
    const [attempted] = await tx
      .select({ id: attempts.id })
      .from(attempts)
      .where(and(eq(attempts.quizId, quizId), eq(attempts.quizVersion, quiz.quizVersion)))
      .limit(1);
    if (attempted) {
      await tx
        .insert(quizVersions)
        .values({
          quizId,
          quizVersion: quiz.quizVersion,
          title: quiz.title,
          durationMinutes: quiz.durationMinutes,
          timeLimit: quiz.timeLimit,
          shortAnswerEvaluation: quiz.shortAnswerEvaluation,
          descriptiveEvaluation: quiz.descriptiveEvaluation,
          showQuestionPoints: quiz.showQuestionPoints,
          contexts: quiz.contexts,
          questions: quiz.questions,
        })
        .onConflictDoNothing();
    }
    await edit(tx);
  });
}

export async function findGivenQuiz(db: Database, profileId: string, quizId: string): Promise<QuizRow | null> {
  const [row] = await db
    .select({ quiz: quizzes })
    .from(quizAssignments)
    .innerJoin(quizzes, eq(quizzes.id, quizAssignments.quizId))
    .where(
      and(
        eq(quizAssignments.profileId, profileId),
        eq(quizAssignments.quizId, quizId),
        eq(quizzes.status, "published"),
      ),
    );
  return row?.quiz ?? null;
}

export async function findAttempt(db: Database, profileId: string, quizId: string): Promise<AttemptRow | null> {
  const [attempt] = await db
    .select()
    .from(attempts)
    .where(and(eq(attempts.profileId, profileId), eq(attempts.quizId, quizId)));
  return attempt ?? null;
}

async function versionContent(db: Database, quiz: QuizRow, version: number): Promise<VersionContent> {
  if (version === quiz.quizVersion) return quiz;
  const [kept] = await db
    .select()
    .from(quizVersions)
    .where(and(eq(quizVersions.quizId, quiz.id), eq(quizVersions.quizVersion, version)));
  if (!kept) throw new Error(`Quiz ${quiz.id} has no kept copy of version ${version}`);
  return kept;
}

async function accountSettings(db: Database, child: ChildProfileRow) {
  const [account] = await db
    .select({ showQuestionPoints: accounts.showQuestionPoints, resultVisibility: accounts.resultVisibility })
    .from(accounts)
    .where(eq(accounts.id, child.accountId));
  if (!account) throw new Error(`Child ${child.id} has no account`);
  return account;
}

export async function resultLevel(db: Database, child: ChildProfileRow, quiz: QuizRow): Promise<ResultVisibility> {
  return quiz.resultVisibility ?? (await accountSettings(db, child)).resultVisibility;
}

export async function quizViewFor(
  db: Database,
  child: ChildProfileRow,
  quiz: QuizRow,
  attempt: AttemptRow | null,
): Promise<AnswerFreeView> {
  const content = await versionContent(db, quiz, attempt?.quizVersion ?? quiz.quizVersion);
  return toAnswerFreeView(
    {
      ...content,
      quizId: quiz.id,
      showQuestionPoints: content.showQuestionPoints ?? (await accountSettings(db, child)).showQuestionPoints,
    },
    (image) => `/quiz-images/${image.imageId}`,
  );
}

export function attemptState(attempt: AttemptRow, level: ResultVisibility): AttemptState {
  const startedAt = attempt.startedAt.toISOString();
  if (attempt.status === "in_progress") return { status: "in_progress", attemptId: attempt.id, startedAt };
  return {
    status: "submitted",
    attemptId: attempt.id,
    startedAt,
    submittedAt: attempt.submittedAt?.toISOString() ?? startedAt,
    marks:
      level === "nothing"
        ? null
        : {
            score: attempt.awaitingMarking ? null : attempt.score,
            maxScore: attempt.maxScore ?? 0,
            awaitingMarking: attempt.awaitingMarking,
          },
  };
}

export async function resultViewFor(
  db: Database,
  quiz: QuizRow,
  attempt: AttemptRow,
  level: ResultVisibility,
): Promise<ResultView> {
  if (level === "nothing" || level === "score_only") return { level };
  const content = await versionContent(db, quiz, attempt.quizVersion);
  const marked = await db.select().from(attemptAnswers).where(eq(attemptAnswers.attemptId, attempt.id));
  return buildResultView(level, content.questions, marked);
}

export async function startAttempt(db: Database, profileId: string, quizId: string): Promise<AttemptRow> {
  return db.transaction(async (tx) => {
    const [quiz] = await tx
      .select({ quizVersion: quizzes.quizVersion })
      .from(quizzes)
      .where(eq(quizzes.id, quizId))
      .for("share");
    if (!quiz) throw new Error(`Quiz ${quizId} disappeared while starting an attempt`);
    await tx.insert(attempts).values({ quizId, profileId, quizVersion: quiz.quizVersion }).onConflictDoNothing();
    const [attempt] = await tx
      .select()
      .from(attempts)
      .where(and(eq(attempts.profileId, profileId), eq(attempts.quizId, quizId)));
    if (!attempt) throw new Error(`Attempt on quiz ${quizId} disappeared`);
    return attempt;
  });
}

export type SubmitOutcome = { ok: true; attempt: AttemptRow } | { ok: false; problems: string[] };

export async function submitAttempt(
  db: Database,
  quiz: QuizRow,
  attempt: AttemptRow,
  submission: Submission,
): Promise<SubmitOutcome> {
  if (attempt.status === "submitted") return { ok: true, attempt };
  const content = await versionContent(db, quiz, attempt.quizVersion);
  const problems = submissionProblems(content.questions, submission.answers);
  if (problems.length > 0) return { ok: false, problems };

  const given = new Map(submission.answers.map((entry) => [entry.questionId, entry.answer]));
  const marking = {
    shortAnswerEvaluation: content.shortAnswerEvaluation,
    descriptiveEvaluation: content.descriptiveEvaluation,
  };
  const marked = content.questions.map((q) => markQuestion(q, given.get(q.id) ?? null, marking));
  const totals = attemptTotals(marked);

  const saved = await db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(attempts)
      .set({ status: "submitted", submittedAt: new Date(), ...totals })
      .where(and(eq(attempts.id, attempt.id), eq(attempts.status, "in_progress")))
      .returning();
    if (!claimed) return null;
    await tx.insert(attemptAnswers).values(marked.map((answer) => ({ attemptId: attempt.id, ...answer })));
    return claimed;
  });
  const final = saved ?? (await findAttempt(db, attempt.profileId, attempt.quizId));
  if (!final) throw new Error(`Attempt ${attempt.id} disappeared while submitting`);
  return { ok: true, attempt: final };
}

export async function listChildQuizzes(db: Database, child: ChildProfileRow): Promise<ChildQuizSummary[]> {
  const profileId = child.id;
  const accountLevel = (await accountSettings(db, child)).resultVisibility;
  const given = await db
    .select({ quiz: quizzes, attempt: attempts })
    .from(quizAssignments)
    .innerJoin(quizzes, eq(quizzes.id, quizAssignments.quizId))
    .leftJoin(attempts, and(eq(attempts.quizId, quizzes.id), eq(attempts.profileId, profileId)))
    .where(and(eq(quizAssignments.profileId, profileId), eq(quizzes.status, "published")))
    .orderBy(asc(quizAssignments.createdAt));
  const givenIds = new Set(given.map((row) => row.quiz.id));
  const earlier = await db
    .select({ quiz: quizzes, attempt: attempts })
    .from(attempts)
    .innerJoin(quizzes, eq(quizzes.id, attempts.quizId))
    .where(and(eq(attempts.profileId, profileId), eq(attempts.status, "submitted")))
    .orderBy(asc(attempts.submittedAt));
  const rows = [...given, ...earlier.filter((row) => !givenIds.has(row.quiz.id))];
  return rows.map(({ quiz, attempt }) => ({
    quizId: quiz.id,
    title: quiz.title,
    questionCount: quiz.questions.length,
    durationMinutes: quiz.durationMinutes,
    attempt: attempt ? attemptState(attempt, quiz.resultVisibility ?? accountLevel) : null,
  }));
}

export async function attemptsInProgress(db: Database, quizId: string): Promise<AttemptInProgressNotice[]> {
  const rows = await db
    .select({ profileId: attempts.profileId, childName: childProfiles.name, startedAt: attempts.startedAt })
    .from(attempts)
    .innerJoin(childProfiles, eq(childProfiles.id, attempts.profileId))
    .where(and(eq(attempts.quizId, quizId), eq(attempts.status, "in_progress")))
    .orderBy(asc(attempts.startedAt));
  return rows.map((row) => ({ ...row, startedAt: row.startedAt.toISOString() }));
}
