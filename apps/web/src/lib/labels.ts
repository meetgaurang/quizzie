import type { Account } from "@quizzie/contract";

type Settings = Account["settings"];

export const RESULT_VISIBILITY_LABELS: Record<Settings["resultVisibility"], string> = {
  score_only: "Score only",
  score_and_results: "Score and results",
  score_results_and_answers: "Score, results and answers",
};

export const EVALUATION_LABELS: Record<Settings["descriptiveEvaluationDefault"], string> = {
  ai_auto: "AI grades automatically",
  ai_suggest: "AI suggests, you confirm",
  manual: "You grade by hand",
};

export function ageLabel(birthYear: number, today: Date = new Date()): string {
  const age = today.getUTCFullYear() - birthYear;
  return `Age ${age - 1}–${age}`;
}
