import {
  type AnswerFreeView,
  type AttemptInProgressNotice,
  type AttemptState,
  type ChildQuizSummary,
  type FinishedChild,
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

export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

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

function latestOf(rows: AttemptRow[]): AttemptRow | null {
  return rows.reduce<AttemptRow | null>(
    (latest, row) => (!latest || row.attemptNumber > latest.attemptNumber ? row : latest),
    null,
  );
}

function currentOf(rows: AttemptRow[], attemptsAllowed: number): AttemptRow | null {
  const latest = latestOf(rows);
  if (!latest || latest.status === "in_progress") return latest;
  const submitted = rows.filter((row) => row.status === "submitted").length;
  return submitted < attemptsAllowed ? null : latest;
}

async function attemptsAllowed(db: Database | Transaction, profileId: string, quizId: string): Promise<number> {
  const [assignment] = await db
    .select({ attemptsAllowed: quizAssignments.attemptsAllowed })
    .from(quizAssignments)
    .where(and(eq(quizAssignments.profileId, profileId), eq(quizAssignments.quizId, quizId)));
  return assignment?.attemptsAllowed ?? 0;
}

function attemptsOf(db: Database | Transaction, profileId: string, quizId: string) {
  return db
    .select()
    .from(attempts)
    .where(and(eq(attempts.profileId, profileId), eq(attempts.quizId, quizId)));
}

export async function findAttempt(db: Database, profileId: string, quizId: string): Promise<AttemptRow | null> {
  const rows = await attemptsOf(db, profileId, quizId);
  return currentOf(rows, await attemptsAllowed(db, profileId, quizId));
}

export async function versionContent(
  db: Database | Transaction,
  quiz: QuizRow,
  version: number,
): Promise<VersionContent> {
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

export async function accountTimeZone(db: Database, child: ChildProfileRow): Promise<string | null> {
  const [account] = await db
    .select({ timeZone: accounts.timeZone })
    .from(accounts)
    .where(eq(accounts.id, child.accountId));
  return account?.timeZone ?? null;
}

export async function earlierResults(
  db: Database,
  quiz: QuizRow,
  current: AttemptRow | null,
  level: ResultVisibility,
): Promise<{ attempt: AttemptState; result: ResultView }[]> {
  if (current?.status !== "submitted" || level === "nothing") return [];
  const rows = await attemptsOf(db, current.profileId, quiz.id);
  const earlier = rows
    .filter((row) => row.status === "submitted" && row.id !== current.id)
    .sort((a, b) => b.attemptNumber - a.attemptNumber);
  return Promise.all(
    earlier.map(async (row) => ({
      attempt: attemptState(row, level),
      result: await resultViewFor(db, quiz, row, level),
    })),
  );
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
    const rows = await attemptsOf(tx, profileId, quizId);
    const current = currentOf(rows, await attemptsAllowed(tx, profileId, quizId));
    if (current) return current;
    const attemptNumber = (latestOf(rows)?.attemptNumber ?? 0) + 1;
    await tx
      .insert(attempts)
      .values({ quizId, profileId, quizVersion: quiz.quizVersion, attemptNumber })
      .onConflictDoNothing();
    const [started] = await tx
      .select()
      .from(attempts)
      .where(and(eq(attempts.profileId, profileId), eq(attempts.quizId, quizId), eq(attempts.status, "in_progress")));
    if (!started) throw new Error(`Attempt on quiz ${quizId} disappeared`);
    return started;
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
  const accountLevel = (await accountSettings(db, child)).resultVisibility;
  const given = await db
    .select({ quiz: quizzes, attemptsAllowed: quizAssignments.attemptsAllowed })
    .from(quizAssignments)
    .innerJoin(quizzes, eq(quizzes.id, quizAssignments.quizId))
    .where(and(eq(quizAssignments.profileId, child.id), eq(quizzes.status, "published")))
    .orderBy(asc(quizAssignments.createdAt));
  const taken = await db
    .select({ quiz: quizzes, attempt: attempts })
    .from(attempts)
    .innerJoin(quizzes, eq(quizzes.id, attempts.quizId))
    .where(eq(attempts.profileId, child.id))
    .orderBy(asc(attempts.submittedAt));
  const attemptsByQuiz = Map.groupBy(
    taken.map((row) => row.attempt),
    (attempt) => attempt.quizId,
  );
  const givenIds = new Set(given.map((row) => row.quiz.id));
  const finishedEarlier = new Map(
    taken
      .filter((row) => !givenIds.has(row.quiz.id) && row.attempt.status === "submitted")
      .map((row) => [row.quiz.id, row.quiz]),
  );
  const rows = [...given, ...[...finishedEarlier.values()].map((quiz) => ({ quiz, attemptsAllowed: 0 }))];
  return rows.map(({ quiz, attemptsAllowed: allowed }) => {
    const attempt = currentOf(attemptsByQuiz.get(quiz.id) ?? [], allowed);
    return {
      quizId: quiz.id,
      title: quiz.title,
      questionCount: quiz.questions.length,
      durationMinutes: quiz.durationMinutes,
      attempt: attempt ? attemptState(attempt, quiz.resultVisibility ?? accountLevel) : null,
    };
  });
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

export async function finishedChildren(
  db: Database,
  quizId: string,
  toMark: Map<string, number>,
  profileId?: string,
): Promise<FinishedChild[]> {
  const rows = await db
    .select({ attempt: attempts, attemptsAllowed: quizAssignments.attemptsAllowed })
    .from(attempts)
    .leftJoin(
      quizAssignments,
      and(eq(quizAssignments.quizId, attempts.quizId), eq(quizAssignments.profileId, attempts.profileId)),
    )
    .where(and(eq(attempts.quizId, quizId), profileId ? eq(attempts.profileId, profileId) : undefined))
    .orderBy(asc(attempts.profileId), asc(attempts.attemptNumber));
  const byChild = Map.groupBy(rows, (row) => row.attempt.profileId);
  return [...byChild.entries()].flatMap(([profileId, childRows]) => {
    const submitted = childRows.map((row) => row.attempt).filter((attempt) => attempt.status === "submitted");
    const last = submitted.at(-1);
    if (!last?.submittedAt) return [];
    const allowed = childRows[0]?.attemptsAllowed ?? 0;
    const taking = childRows.some((row) => row.attempt.status === "in_progress");
    return [
      {
        profileId,
        attemptsSubmitted: submitted.length,
        lastSubmittedAt: last.submittedAt.toISOString(),
        marks: {
          score: last.awaitingMarking ? null : last.score,
          maxScore: last.maxScore ?? 0,
          awaitingMarking: last.awaitingMarking,
        },
        toMark: toMark.get(profileId) ?? 0,
        next: taking ? "taking_again" : allowed > submitted.length ? "reassigned" : "nothing",
      },
    ];
  });
}

async function lockedAttempts(tx: Transaction, quiz: QuizRow, profileId: string) {
  await tx.select({ id: quizzes.id }).from(quizzes).where(eq(quizzes.id, quiz.id)).for("update");
  const [owned] = await tx
    .select({ name: childProfiles.name })
    .from(childProfiles)
    .where(and(eq(childProfiles.id, profileId), eq(childProfiles.accountId, quiz.accountId ?? "")));
  if (!owned) return null;
  const rows = await attemptsOf(tx, profileId, quiz.id);
  return {
    name: owned.name,
    submitted: rows.filter((row) => row.status === "submitted").length,
    taking: rows.some((row) => row.status === "in_progress"),
  };
}

export async function assignChild(
  db: Database,
  quiz: QuizRow,
  profileId: string,
): Promise<"assigned" | "unknown_profile"> {
  return db.transaction(async (tx) => {
    const found = await lockedAttempts(tx, quiz, profileId);
    if (!found) return "unknown_profile";
    await tx.insert(quizAssignments).values({ quizId: quiz.id, profileId }).onConflictDoNothing();
    return "assigned";
  });
}

export async function unassignChild(
  db: Database,
  quiz: QuizRow,
  profileId: string,
): Promise<"unassigned" | "unknown_profile" | { taking: string }> {
  return db.transaction(async (tx) => {
    const found = await lockedAttempts(tx, quiz, profileId);
    if (!found) return "unknown_profile";
    if (found.taking) return { taking: found.name };
    await tx
      .delete(quizAssignments)
      .where(and(eq(quizAssignments.quizId, quiz.id), eq(quizAssignments.profileId, profileId)));
    return "unassigned";
  });
}

export type ReassignOutcome = "reassigned" | "unknown_profile" | "not_finished" | "taking_it";

export async function reassign(db: Database, quiz: QuizRow, profileId: string): Promise<ReassignOutcome> {
  return db.transaction(async (tx) => {
    const found = await lockedAttempts(tx, quiz, profileId);
    if (!found) return "unknown_profile";
    if (found.taking) return "taking_it";
    if (found.submitted === 0) return "not_finished";
    const attemptsAllowed = found.submitted + 1;
    await tx
      .insert(quizAssignments)
      .values({ quizId: quiz.id, profileId, attemptsAllowed })
      .onConflictDoUpdate({ target: [quizAssignments.quizId, quizAssignments.profileId], set: { attemptsAllowed } });
    return "reassigned";
  });
}

export type CancelReassignOutcome = "cancelled" | "unknown_profile" | "not_reassigned" | "taking_it";

export async function cancelReassign(db: Database, quiz: QuizRow, profileId: string): Promise<CancelReassignOutcome> {
  return db.transaction(async (tx) => {
    const found = await lockedAttempts(tx, quiz, profileId);
    if (!found) return "unknown_profile";
    if (found.taking) return "taking_it";
    const allowed = await attemptsAllowed(tx, profileId, quiz.id);
    if (found.submitted === 0 || allowed <= found.submitted) return "not_reassigned";
    await tx
      .update(quizAssignments)
      .set({ attemptsAllowed: found.submitted })
      .where(and(eq(quizAssignments.quizId, quiz.id), eq(quizAssignments.profileId, profileId)));
    return "cancelled";
  });
}
