import {
  type Answer,
  type AnswerOf,
  DESCRIPTIVE_LIMITS,
  type DescriptiveEvaluation,
  displayOrder,
  type GradedBy,
  type GradingStatus,
  type QuestionResult,
  SHORT_TEXT_LIMIT,
  type ShortAnswerEvaluation,
  type StoredQuestion,
  type StoredQuestionOf,
} from "@quizzie/contract";

export type Marking = { shortAnswerEvaluation: ShortAnswerEvaluation; descriptiveEvaluation: DescriptiveEvaluation };

export type MarkedAnswer = {
  questionId: string;
  answer: Answer | null;
  gradedBy: GradedBy;
  gradingStatus: GradingStatus;
  result: QuestionResult | null;
  pointsAwarded: number | null;
  maxPoints: number;
};

type Mark = Pick<MarkedAnswer, "gradedBy" | "gradingStatus" | "result" | "pointsAwarded">;

export function roundPoints(points: number): number {
  return Math.round(points * 100) / 100;
}

export function normalizeText(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

export function matchesAccepted(text: string, accepted: string[] | null): boolean {
  const given = normalizeText(text);
  return given !== "" && (accepted ?? []).some((candidate) => normalizeText(candidate) === given);
}

export function resultForShare(share: number): QuestionResult {
  return share >= 1 ? "correct" : share > 0 ? "partially_correct" : "incorrect";
}

function graded(gradedBy: GradedBy, points: number, share: number): Mark {
  return {
    gradedBy,
    gradingStatus: "graded",
    result: resultForShare(share),
    pointsAwarded: roundPoints(points * share),
  };
}

const pending = (gradedBy: GradedBy): Mark => ({
  gradedBy,
  gradingStatus: "pending",
  result: null,
  pointsAwarded: null,
});

function allOrNothing(correct: boolean): number {
  return correct ? 1 : 0;
}

function multiSelectShare(q: StoredQuestionOf<"multi_select">, answer: AnswerOf<"multi_select"> | null): number {
  const correct = new Set(q.correctOptionIds ?? []);
  const picked = answer?.optionIds ?? [];
  const rightPicks = picked.filter((id) => correct.has(id)).length;
  if (rightPicks === correct.size && picked.length === correct.size) return 1;
  if (picked.length === q.options.length) return 0;
  return rightPicks > 0 ? 0.5 : 0;
}

function matchingShare(q: StoredQuestionOf<"matching">, answer: AnswerOf<"matching"> | null): number {
  const correct = new Map((q.correctPairs ?? []).map((pair) => [pair.leftId, pair.rightId]));
  const right = (answer?.pairs ?? []).filter((pair) => correct.get(pair.leftId) === pair.rightId).length;
  return right / q.leftItems.length;
}

function orderingShare(q: StoredQuestionOf<"ordering">, answer: AnswerOf<"ordering"> | null): number {
  const order = answer?.order ?? displayOrder(q.items, q.correctOrder).map((item) => item.id);
  const correct = q.correctOrder ?? [];
  return order.filter((id, index) => correct[index] === id).length / q.items.length;
}

function unmatchedWaitsFor(marking: Marking): GradedBy | null {
  if (marking.shortAnswerEvaluation === "accepted_answers_then_ai") return "ai";
  if (marking.shortAnswerEvaluation === "accepted_answers_then_parent") return "parent";
  return null;
}

function markParts(
  parts: { id: string; acceptedAnswers: string[] | null }[],
  given: { id: string; text: string }[],
  points: number,
  marking: Marking,
): Mark {
  const texts = new Map(given.map((part) => [part.id, part.text]));
  const right = parts.filter((part) => matchesAccepted(texts.get(part.id) ?? "", part.acceptedAnswers)).length;
  const unmatchedTyped = parts.some(
    (part) =>
      !matchesAccepted(texts.get(part.id) ?? "", part.acceptedAnswers) &&
      normalizeText(texts.get(part.id) ?? "") !== "",
  );
  const waitsFor = unmatchedWaitsFor(marking);
  if (unmatchedTyped && waitsFor) return pending(waitsFor);
  return graded("accepted_answer", points, right / parts.length);
}

function markShortAnswer(
  q: StoredQuestionOf<"short_answer">,
  answer: AnswerOf<"short_answer"> | null,
  marking: Marking,
) {
  const text = answer?.text ?? "";
  const points = q.points ?? 0;
  if (matchesAccepted(text, q.acceptedAnswers)) return graded("accepted_answer", points, 1);
  const waitsFor = unmatchedWaitsFor(marking);
  if (normalizeText(text) !== "" && waitsFor) return pending(waitsFor);
  return graded("accepted_answer", points, 0);
}

function markDescriptive(answer: AnswerOf<"descriptive"> | null, points: number, marking: Marking): Mark {
  const blank = answer === null || (answer.kind === "text" && answer.text.trim() === "");
  if (blank) return graded("automatic", points, 0);
  return pending(marking.descriptiveEvaluation === "manual" ? "parent" : "ai");
}

function answerOf<T extends Answer["type"]>(answer: Answer | null, type: T): AnswerOf<T> | null {
  return answer?.type === type ? (answer as AnswerOf<T>) : null;
}

export function markQuestion(q: StoredQuestion, answer: Answer | null, marking: Marking): MarkedAnswer {
  const points = q.points ?? 0;
  const mark = ((): Mark => {
    switch (q.type) {
      case "single_choice":
        return graded("automatic", points, allOrNothing(answerOf(answer, q.type)?.optionId === q.correctOptionId));
      case "true_false":
        return graded("automatic", points, allOrNothing(answerOf(answer, q.type)?.value === q.correctAnswer));
      case "multi_select":
        return graded("automatic", points, multiSelectShare(q, answerOf(answer, q.type)));
      case "matching":
        return graded("automatic", points, matchingShare(q, answerOf(answer, q.type)));
      case "ordering":
        return graded("automatic", points, orderingShare(q, answerOf(answer, q.type)));
      case "short_answer":
        return markShortAnswer(q, answerOf(answer, q.type), marking);
      case "diagram_labelling":
        return markParts(q.labels, answerOf(answer, q.type)?.labels ?? [], points, marking);
      case "fill_in_blanks":
        return markParts(q.blanks, answerOf(answer, q.type)?.blanks ?? [], points, marking);
      case "descriptive":
        return markDescriptive(answerOf(answer, q.type), points, marking);
    }
  })();
  return { questionId: q.id, answer, maxPoints: points, ...mark };
}

function idsProblem(label: string, given: string[], allowed: string[]): string | null {
  const known = new Set(allowed);
  return given.every((id) => known.has(id)) ? null : `${label} doesn't belong to this question`;
}

function textProblem(texts: string[], limit: number): string | null {
  return texts.some((text) => text.length > limit) ? `An answer is longer than ${limit} characters` : null;
}

function answerProblem(q: StoredQuestion, answer: Answer): string | null {
  if (answer.type !== q.type) return `A ${q.type} question can't take a ${answer.type} answer`;
  switch (answer.type) {
    case "single_choice":
      return idsProblem(
        "The option",
        [answer.optionId],
        (q as StoredQuestionOf<"single_choice">).options.map((o) => o.id),
      );
    case "multi_select":
      return idsProblem(
        "An option",
        answer.optionIds,
        (q as StoredQuestionOf<"multi_select">).options.map((o) => o.id),
      );
    case "true_false":
      return null;
    case "short_answer":
      return textProblem([answer.text], SHORT_TEXT_LIMIT);
    case "matching": {
      const m = q as StoredQuestionOf<"matching">;
      return (
        idsProblem(
          "A left item",
          answer.pairs.map((p) => p.leftId),
          m.leftItems.map((i) => i.id),
        ) ??
        idsProblem(
          "A right item",
          answer.pairs.map((p) => p.rightId),
          m.rightItems.map((i) => i.id),
        )
      );
    }
    case "ordering": {
      const items = (q as StoredQuestionOf<"ordering">).items.map((i) => i.id);
      if (answer.order.length !== items.length) return "Every item must be placed exactly once";
      return idsProblem("An item", answer.order, items);
    }
    case "diagram_labelling":
      return (
        idsProblem(
          "A label",
          answer.labels.map((l) => l.id),
          (q as StoredQuestionOf<"diagram_labelling">).labels.map((l) => l.id),
        ) ??
        textProblem(
          answer.labels.map((l) => l.text),
          SHORT_TEXT_LIMIT,
        )
      );
    case "fill_in_blanks":
      return (
        idsProblem(
          "A blank",
          answer.blanks.map((b) => b.id),
          (q as StoredQuestionOf<"fill_in_blanks">).blanks.map((b) => b.id),
        ) ??
        textProblem(
          answer.blanks.map((b) => b.text),
          SHORT_TEXT_LIMIT,
        )
      );
    case "descriptive":
      if (answer.kind === "upload") return "Uploading a photo as an answer isn't available yet";
      return textProblem([answer.text], DESCRIPTIVE_LIMITS[(q as StoredQuestionOf<"descriptive">).length]);
  }
}

export function submissionProblems(
  questions: StoredQuestion[],
  entries: { questionId: string; answer: Answer | null }[],
): string[] {
  const byId = new Map(questions.map((q, index) => [q.id, { q, number: index + 1 }]));
  const seen = new Set<string>();
  const problems: string[] = [];
  for (const entry of entries) {
    const found = byId.get(entry.questionId);
    if (!found) problems.push(`There's no question ${entry.questionId} in this quiz`);
    else if (seen.has(entry.questionId)) problems.push(`Question ${found.number} is answered twice`);
    else if (entry.answer) {
      const problem = answerProblem(found.q, entry.answer);
      if (problem) problems.push(`Question ${found.number}: ${problem}`);
    }
    seen.add(entry.questionId);
  }
  questions.forEach((q, index) => {
    if (!seen.has(q.id)) problems.push(`Question ${index + 1} is missing; send null for a skipped question`);
  });
  return problems;
}

export function attemptTotals(marked: MarkedAnswer[]) {
  const awaitingMarking = marked.some((answer) => answer.gradingStatus === "pending");
  const aiMarking = marked.some((answer) => answer.gradedBy === "ai" && answer.gradingStatus === "pending");
  const sum = (values: number[]) => roundPoints(values.reduce((total, value) => total + value, 0));
  return {
    score: sum(marked.map((answer) => answer.pointsAwarded ?? 0)),
    maxScore: sum(marked.map((answer) => answer.maxPoints)),
    awaitingMarking,
    aiMarking,
  };
}
