import type { AnswerBasis, QuestionType, QuizLevel } from "@quizzie/contract";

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

export function pointsText(points: number | null): string {
  if (points === null) return "No points yet";
  return `${points} ${points === 1 ? "point" : "points"}`;
}
