import type { ProfileRemoval } from "@quizzie/contract";
import { and, eq, sql } from "drizzle-orm";
import type { Database } from "./db/client.ts";
import { attemptAnswers, attempts, childDevices, quizAssignments } from "./db/schema.ts";

export async function whatRemovalDeletes(db: Database, profileId: string): Promise<ProfileRemoval> {
  const [devices] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(childDevices)
    .where(eq(childDevices.profileId, profileId));
  const [quizzes] = await db.select({ count: sql<number>`count(*)::int` }).from(
    db
      .select({ quizId: quizAssignments.quizId })
      .from(quizAssignments)
      .where(eq(quizAssignments.profileId, profileId))
      .union(db.select({ quizId: attempts.quizId }).from(attempts).where(eq(attempts.profileId, profileId)))
      .as("quizzes"),
  );
  const [attemptCounts] = await db
    .select({
      finished: sql<number>`count(*) filter (where ${attempts.status} = 'submitted')::int`,
      inProgress: sql<number>`count(*) filter (where ${attempts.status} = 'in_progress')::int`,
    })
    .from(attempts)
    .where(eq(attempts.profileId, profileId));
  const [toMark] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(attemptAnswers)
    .innerJoin(attempts, eq(attempts.id, attemptAnswers.attemptId))
    .where(
      and(
        eq(attempts.profileId, profileId),
        eq(attempts.status, "submitted"),
        eq(attemptAnswers.gradedBy, "parent"),
        eq(attemptAnswers.gradingStatus, "pending"),
      ),
    );
  return {
    devices: devices?.count ?? 0,
    quizzes: quizzes?.count ?? 0,
    finishedAttempts: attemptCounts?.finished ?? 0,
    attemptsInProgress: attemptCounts?.inProgress ?? 0,
    answersToMark: toMark?.count ?? 0,
  };
}
