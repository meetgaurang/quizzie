import type { Account } from "@quizzie/contract";

type Settings = Account["settings"];

export const RESULT_VISIBILITY_LABELS: Record<Settings["resultVisibility"], string> = {
  nothing: "Nothing, only that it's done",
  score_only: "Score only",
  score_and_results: "Score and results",
  score_results_and_answers: "Score, results and answers",
};

export const SHORT_ANSWER_EVALUATION_LABELS: Record<Settings["shortAnswerEvaluationDefault"], string> = {
  accepted_answers_only: "Accepted answers only",
  accepted_answers_then_ai: "Accepted answers, then AI",
  accepted_answers_then_parent: "Accepted answers, then you",
};

export const DESCRIPTIVE_EVALUATION_LABELS: Record<Settings["descriptiveEvaluationDefault"], string> = {
  ai_auto: "AI grades automatically",
  ai_suggest: "AI suggests, you confirm",
  manual: "You grade by hand",
};

export function ageLabel(birthYear: number, today: Date = new Date()): string {
  const age = today.getUTCFullYear() - birthYear;
  return `Age ${age - 1}–${age}`;
}
