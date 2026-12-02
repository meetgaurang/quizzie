import { answerOfType, type Answer, type TextPart } from "./answers";
import type { Question } from "./schema";

export type MarkingStatus = "graded" | "needs_ai" | "needs_parent";
export type MarkingResult = "correct" | "partially_correct" | "incorrect" | "awaiting_grading";

export type PartMarking = { id: string; correct: boolean | null };

export type Marking = {
  status: MarkingStatus;
  result: MarkingResult;
  pointsAwarded: number | null;
  maxPoints: number;
  parts?: PartMarking[];
};

export function normaliseText(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function graded(points: number, awarded: number, result: Exclude<MarkingResult, "awaiting_grading">): Marking {
  return { status: "graded", result, pointsAwarded: round2(awarded), maxPoints: points };
}

function allOrNothing(points: number, correct: boolean): Marking {
  return correct ? graded(points, points, "correct") : graded(points, 0, "incorrect");
}

function shareOfPoints(points: number, correct: number, total: number): Marking {
  const result = correct === total ? "correct" : correct === 0 ? "incorrect" : "partially_correct";
  return graded(points, (points * correct) / total, result);
}

function matchesAccepted(text: string, acceptedAnswers: string[]): boolean {
  const given = normaliseText(text);
  return acceptedAnswers.some((accepted) => normaliseText(accepted) === given);
}

function markTextParts(
  points: number,
  parts: { id: string; acceptedAnswers: string[] }[],
  given: TextPart[],
  aiAllowed: boolean,
): Marking {
  const marked: PartMarking[] = parts.map((part) => {
    const text = given.find((g) => g.id === part.id)?.text.trim() ?? "";
    if (text === "") return { id: part.id, correct: false };
    if (matchesAccepted(text, part.acceptedAnswers)) return { id: part.id, correct: true };
    return { id: part.id, correct: aiAllowed ? null : false };
  });
  if (marked.some((part) => part.correct === null)) {
    return { status: "needs_ai", result: "awaiting_grading", pointsAwarded: null, maxPoints: points, parts: marked };
  }
  const correct = marked.filter((part) => part.correct).length;
  return { ...shareOfPoints(points, correct, parts.length), parts: marked };
}

export function markAnswer(question: Question, answer: Answer | null): Marking {
  const points = question.points;
  switch (question.type) {
    case "single_choice": {
      const a = answerOfType(answer, "single_choice");
      return allOrNothing(points, a?.optionId === question.correctOptionId);
    }
    case "true_false": {
      const a = answerOfType(answer, "true_false");
      return allOrNothing(points, a !== null && a.value === question.correctAnswer);
    }
    case "multi_select": {
      const picked = new Set(answerOfType(answer, "multi_select")?.optionIds ?? []);
      const correct = new Set(question.correctOptionIds);
      const pickedCorrect = [...picked].filter((id) => correct.has(id)).length;
      const exact = pickedCorrect === correct.size && picked.size === correct.size;
      if (exact) return graded(points, points, "correct");
      const pickedEverything = picked.size === question.options.length;
      if (pickedCorrect === 0 || pickedEverything) return graded(points, 0, "incorrect");
      return graded(points, points / 2, "partially_correct");
    }
    case "short_answer": {
      const text = answerOfType(answer, "short_answer")?.text.trim() ?? "";
      if (text === "") return graded(points, 0, "incorrect");
      if (matchesAccepted(text, question.acceptedAnswers)) return graded(points, points, "correct");
      if (question.evaluation === "accepted_answers_only") return graded(points, 0, "incorrect");
      return { status: "needs_ai", result: "awaiting_grading", pointsAwarded: null, maxPoints: points };
    }
    case "matching": {
      const pairs = answerOfType(answer, "matching")?.pairs ?? [];
      const correct = question.correctPairs.filter((expected) =>
        pairs.some((p) => p.leftId === expected.leftId && p.rightId === expected.rightId),
      ).length;
      return shareOfPoints(points, correct, question.leftItems.length);
    }
    case "ordering": {
      const order = answerOfType(answer, "ordering")?.order ?? [];
      const inPlace = question.correctOrder.filter((id, index) => order[index] === id).length;
      return shareOfPoints(points, inPlace, question.items.length);
    }
    case "diagram_labelling": {
      const given = answerOfType(answer, "diagram_labelling")?.labels ?? [];
      const aiAllowed = question.wordBank === null && question.evaluation === "accepted_answers_then_ai";
      return markTextParts(points, question.labels, given, aiAllowed);
    }
    case "fill_in_blanks": {
      const given = answerOfType(answer, "fill_in_blanks")?.blanks ?? [];
      const aiAllowed = question.wordBank === null && question.evaluation === "accepted_answers_then_ai";
      return markTextParts(points, question.blanks, given, aiAllowed);
    }
    case "descriptive": {
      const text = answerOfType(answer, "descriptive")?.text.trim() ?? "";
      if (text === "") return graded(points, 0, "incorrect");
      const status = question.evaluation === "manual" ? "needs_parent" : "needs_ai";
      return { status, result: "awaiting_grading", pointsAwarded: null, maxPoints: points };
    }
  }
}
