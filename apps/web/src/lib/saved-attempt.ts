import { answerSchema } from "@quizzie/contract";
import { z } from "zod";

const savedAttemptSchema = z.object({
  startedAt: z.iso.datetime({ offset: true }),
  answers: z.record(z.string(), answerSchema.nullable()),
});
export type SavedAttempt = z.infer<typeof savedAttemptSchema>;

const keyFor = (attemptId: string) => `quizzie.attempt.${attemptId}`;

export function readSavedAttempt(attemptId: string): SavedAttempt | null {
  try {
    const parsed = savedAttemptSchema.safeParse(JSON.parse(window.localStorage.getItem(keyFor(attemptId)) ?? "null"));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function saveAttempt(attemptId: string, saved: SavedAttempt): void {
  try {
    window.localStorage.setItem(keyFor(attemptId), JSON.stringify(saved));
  } catch {}
}

export function forgetSavedAttempt(attemptId: string): void {
  try {
    window.localStorage.removeItem(keyFor(attemptId));
  } catch {}
}
