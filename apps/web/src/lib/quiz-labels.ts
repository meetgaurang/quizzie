import type { AnswerBasis, QuestionType, QuizLevel, TimeLimit } from "@quizzie/contract";

export const TYPE_LABELS: Record<QuestionType, string> = {
  single_choice: "Single choice",
  multi_select: "Multi-select",
  true_false: "True or false",
  short_answer: "Short answer",
  matching: "Matching",
  ordering: "Ordering",
  diagram_labelling: "Diagram labelling",
  fill_in_blanks: "Fill in the blanks",
  descriptive: "Written answer",
};

export const ANSWER_BASIS_LABELS: Record<AnswerBasis, string> = {
  answer_key: "From answer key",
  ai_solved: "AI answer",
  manual_entry: "Entered manually",
  none: "No answer yet",
};

export function levelText(level: QuizLevel | null): string | null {
  if (!level) return null;
  const ages = level.ages.min === level.ages.max ? `age ${level.ages.min}` : `ages ${level.ages.min}–${level.ages.max}`;
  return level.label ? `${level.label} (${ages})` : `For ${ages}`;
}

export function totalPointsText(questions: { points: number | null }[]): string {
  const total = Math.round(questions.reduce((sum, q) => sum + (q.points ?? 0), 0) * 100) / 100;
  const unscored = questions.filter((q) => q.points === null).length;
  return unscored > 0 ? `${pointsText(total)} so far` : pointsText(total);
}

export function pointsText(points: number | null): string {
  if (points === null) return "No points yet";
  return `${points} ${points === 1 ? "point" : "points"}`;
}

export const TIME_LIMIT_LABELS: Record<TimeLimit, string> = {
  none: "No time limit",
  not_enforced: "Time limit (not enforced)",
  enforced: "Time limit (enforced)",
};

export function durationText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const parts = [
    hours > 0 ? `${hours} ${hours === 1 ? "hour" : "hours"}` : null,
    rest > 0 ? `${rest} ${rest === 1 ? "minute" : "minutes"}` : null,
  ];
  return parts.filter(Boolean).join(" ");
}

export function timeLimitText(quiz: { durationMinutes: number | null; timeLimit: TimeLimit }): string | null {
  if (quiz.timeLimit === "none" || quiz.durationMinutes === null) return null;
  const duration = durationText(quiz.durationMinutes);
  return quiz.timeLimit === "enforced" ? `${duration}, enforced` : duration;
}

export function scoreText(attempt: { score: number | null; maxScore: number }): string {
  return attempt.score === null ? "Waiting to be marked" : `${attempt.score} out of ${attempt.maxScore}`;
}

export function agoText(iso: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

export function toMarkText(count: number): string {
  return `${count} ${count === 1 ? "answer" : "answers"} to mark`;
}

export type WhenText = { day: string; time: string; relative: boolean };

export function whenText(iso: string, timeZone: string | null, now: Date = new Date()): WhenText {
  const zone = timeZone ?? undefined;
  const dayKey = (date: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
      date,
    );
  const at = new Date(iso);
  const time = new Intl.DateTimeFormat("en-AU", { timeZone: zone, hour: "numeric", minute: "2-digit", hour12: true })
    .format(at)
    .replace(/\s/g, " ")
    .toLowerCase();
  if (dayKey(at) === dayKey(now)) return { day: "Today", time, relative: true };
  if (dayKey(at) === dayKey(new Date(now.getTime() - 86_400_000))) return { day: "Yesterday", time, relative: true };
  const sameYear = dayKey(at).slice(0, 4) === dayKey(now).slice(0, 4);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  })
    .format(at)
    .replace(",", "");
  return { day: parts, time, relative: false };
}
