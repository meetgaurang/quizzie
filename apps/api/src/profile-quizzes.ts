import type { ProfileQuiz } from "@quizzie/contract";
import { eq, inArray } from "drizzle-orm";
import { finishedChildren } from "./attempts.ts";
import type { Database } from "./db/client.ts";
import { attempts, quizAssignments, quizzes } from "./db/schema.ts";
import { answersToMark } from "./parent-marking.ts";

export async function profileQuizzes(db: Database, profileId: string): Promise<ProfileQuiz[]> {
  const assigned = await db
    .select({ quizId: quizAssignments.quizId })
    .from(quizAssignments)
    .where(eq(quizAssignments.profileId, profileId));
  const attempted = await db
    .select({ quizId: attempts.quizId, status: attempts.status, startedAt: attempts.startedAt })
    .from(attempts)
    .where(eq(attempts.profileId, profileId));
  const quizIds = [...new Set([...assigned, ...attempted].map((row) => row.quizId))];
  if (quizIds.length === 0) return [];
  const rows = await db
    .select({ id: quizzes.id, title: quizzes.title })
    .from(quizzes)
    .where(inArray(quizzes.id, quizIds));
  const toMark = await answersToMark(db, quizIds);
  const assignedIds = new Set(assigned.map((row) => row.quizId));
  return Promise.all(
    rows.map(async (quiz) => {
      const taking = attempted.find((row) => row.quizId === quiz.id && row.status === "in_progress");
      const finished = await finishedChildren(db, quiz.id, toMark.get(quiz.id) ?? new Map(), profileId);
      return {
        quizId: quiz.id,
        title: quiz.title,
        assigned: assignedIds.has(quiz.id),
        takingSince: taking ? taking.startedAt.toISOString() : null,
        finished: finished[0] ?? null,
      };
    }),
  );
}
