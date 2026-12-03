import type { AnswerBasis, Evaluation, QuestionType, QuizLevel } from "@quizzie/contract";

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

export const QUESTION_EVALUATION_LABELS: Record<Evaluation, string> = {
  automatic: "Marked automatically",
  accepted_answers_then_ai: "Accepted answers, then AI",
  accepted_answers_only: "Accepted answers only",
  ai_auto: "AI grades automatically",
  ai_suggest: "AI suggests, you confirm",
  manual: "You grade by hand",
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
