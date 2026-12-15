import type { Answer, ViewQuestion } from "@quizzie/contract";

function allFilled(ids: string[], parts: { id: string; text: string }[]): boolean {
  return ids.every((id) => parts.some((part) => part.id === id && part.text.trim() !== ""));
}

export function isComplete(question: ViewQuestion, answer: Answer | null): boolean {
  if (question.type === "ordering") return true;
  if (!answer) return false;
  switch (question.type) {
    case "single_choice":
    case "true_false":
      return answer.type === question.type;
    case "multi_select":
      return answer.type === "multi_select" && answer.optionIds.length > 0;
    case "short_answer":
      return answer.type === "short_answer" && answer.text.trim() !== "";
    case "descriptive":
      return answer.type === "descriptive" && (answer.kind === "upload" || answer.text.trim() !== "");
    case "matching":
      return (
        answer.type === "matching" &&
        question.leftItems.every((left) => answer.pairs.some((pair) => pair.leftId === left.id))
      );
    case "fill_in_blanks":
      return (
        answer.type === "fill_in_blanks" &&
        allFilled(
          question.blanks.map((blank) => blank.id),
          answer.blanks,
        )
      );
    case "diagram_labelling":
      return (
        answer.type === "diagram_labelling" &&
        allFilled(
          question.labels.map((label) => label.id),
          answer.labels,
        )
      );
  }
}
