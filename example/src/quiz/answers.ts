import type { QuestionType } from "./schema";

export type TextPart = { id: string; text: string };

export type Answer =
  | { type: "single_choice"; optionId: string }
  | { type: "multi_select"; optionIds: string[] }
  | { type: "true_false"; value: boolean }
  | { type: "short_answer"; text: string }
  | { type: "matching"; pairs: { leftId: string; rightId: string }[] }
  | { type: "ordering"; order: string[] }
  | { type: "diagram_labelling"; labels: TextPart[] }
  | { type: "fill_in_blanks"; blanks: TextPart[] }
  | { type: "descriptive"; kind: "text"; text: string };

export type AnswerOf<T extends QuestionType> = Extract<Answer, { type: T }>;

export const SHORT_TEXT_LIMIT = 200;

export const DESCRIPTIVE_LIMITS = {
  short: 2000,
  long: 5000,
  essay: 30000,
} as const;

export function answerOfType<T extends QuestionType>(answer: Answer | null | undefined, type: T): AnswerOf<T> | null {
  return answer && answer.type === type ? (answer as AnswerOf<T>) : null;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
}

function trimParts(parts: TextPart[]): TextPart[] {
  return parts.map((part) => ({ id: part.id, text: part.text.trim() })).filter((part) => part.text !== "");
}

export function finalAnswer(answer: Answer | null): Answer | null {
  if (answer === null) return null;
  switch (answer.type) {
    case "multi_select":
      return answer.optionIds.length === 0 ? null : answer;
    case "short_answer":
    case "descriptive": {
      const text = answer.text.trim();
      return text === "" ? null : { ...answer, text };
    }
    case "matching":
      return answer.pairs.length === 0 ? null : answer;
    case "diagram_labelling": {
      const labels = trimParts(answer.labels);
      return labels.length === 0 ? null : { type: "diagram_labelling", labels };
    }
    case "fill_in_blanks": {
      const blanks = trimParts(answer.blanks);
      return blanks.length === 0 ? null : { type: "fill_in_blanks", blanks };
    }
    case "single_choice":
    case "true_false":
    case "ordering":
      return answer;
  }
}
