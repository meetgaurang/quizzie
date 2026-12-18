import {
  type Answer,
  type AnsweredRow,
  blankIdsInPrompt,
  displayOrder,
  type QuestionOutcome,
  type ResultView,
  type ResultVisibility,
  type StoredQuestion,
} from "@quizzie/contract";
import type { AttemptAnswerRow } from "./db/schema.ts";

type Choice = { id: string; text: string | null; image: { description: string } | null };

function choiceText(choice: Choice | undefined): string {
  if (!choice) return "?";
  return choice.text ?? choice.image?.description ?? "Picture";
}

function byId<T extends { id: string }>(items: T[], id: string): T | undefined {
  return items.find((item) => item.id === id);
}

function numbered(texts: string[]): string[] {
  return texts.map((text, index) => `${index + 1}. ${text}`);
}

function filledOrNull(lines: string[]): string[] | null {
  return lines.length > 0 ? lines : null;
}

export function blankOrder(question: Extract<StoredQuestion, { type: "fill_in_blanks" }>): string[] {
  const inPrompt = blankIdsInPrompt(question.prompt);
  return inPrompt.length > 0 ? inPrompt : question.blanks.map((blank) => blank.id);
}

export function promptText(question: StoredQuestion): string {
  if (question.type !== "fill_in_blanks") return question.prompt;
  const order = blankOrder(question);
  return question.prompt.replace(/\[\[([^\]]*)\]\]/g, (_, id: string) => `(${order.indexOf(id) + 1})\u00a0____`);
}

export function answerLines(question: StoredQuestion, answer: Answer | null): string[] | null {
  if (question.type === "ordering" && (answer === null || answer.type === "ordering")) {
    const order = answer?.order ?? displayOrder(question.items, question.correctOrder).map((item) => item.id);
    return numbered(order.map((id) => choiceText(byId(question.items, id))));
  }
  if (answer === null || answer.type !== question.type) return null;
  switch (answer.type) {
    case "single_choice":
      return question.type === "single_choice" ? [choiceText(byId(question.options, answer.optionId))] : null;
    case "multi_select":
      return question.type === "multi_select"
        ? question.options.filter((option) => answer.optionIds.includes(option.id)).map(choiceText)
        : null;
    case "true_false":
      return [answer.value ? "True" : "False"];
    case "short_answer":
      return answer.text.trim() ? [answer.text.trim()] : null;
    case "matching": {
      if (question.type !== "matching" || answer.pairs.length === 0) return null;
      return question.leftItems.map((left) => {
        const pair = answer.pairs.find((candidate) => candidate.leftId === left.id);
        const right = pair ? choiceText(byId(question.rightItems, pair.rightId)) : "Not matched";
        return `${choiceText(left)} → ${right}`;
      });
    }
    case "diagram_labelling": {
      if (question.type !== "diagram_labelling") return null;
      const lines = question.labels.map((label) => {
        const text = answer.labels.find((part) => part.id === label.id)?.text.trim();
        return `${label.marker}: ${text || "Not answered"}`;
      });
      return answer.labels.some((part) => part.text.trim()) ? lines : null;
    }
    case "fill_in_blanks": {
      if (question.type !== "fill_in_blanks") return null;
      const lines = blankOrder(question).map((id, index) => {
        const text = answer.blanks.find((part) => part.id === id)?.text.trim();
        return `(${index + 1}) ${text || "Not answered"}`;
      });
      return answer.blanks.some((part) => part.text.trim()) ? lines : null;
    }
    case "descriptive":
      if (answer.kind === "upload") {
        return [answer.uploadIds.length === 1 ? "1 photo sent" : `${answer.uploadIds.length} photos sent`];
      }
      return answer.text.trim() ? [answer.text.trim()] : null;
    default:
      return null;
  }
}

export function correctLines(question: StoredQuestion): string[] | null {
  switch (question.type) {
    case "single_choice":
      return question.correctOptionId === null ? null : [choiceText(byId(question.options, question.correctOptionId))];
    case "multi_select": {
      const correct = question.correctOptionIds;
      return correct === null
        ? null
        : filledOrNull(question.options.filter((o) => correct.includes(o.id)).map(choiceText));
    }
    case "true_false":
      return question.correctAnswer === null ? null : [question.correctAnswer ? "True" : "False"];
    case "short_answer":
      return question.acceptedAnswers?.[0] ? [question.acceptedAnswers[0]] : null;
    case "matching": {
      const pairs = question.correctPairs;
      if (pairs === null) return null;
      return filledOrNull(
        question.leftItems.flatMap((left) => {
          const pair = pairs.find((candidate) => candidate.leftId === left.id);
          return pair ? [`${choiceText(left)} → ${choiceText(byId(question.rightItems, pair.rightId))}`] : [];
        }),
      );
    }
    case "ordering":
      return question.correctOrder === null
        ? null
        : numbered(question.correctOrder.map((id) => choiceText(byId(question.items, id))));
    case "diagram_labelling":
      return question.labels.every((label) => label.acceptedAnswers?.[0])
        ? question.labels.map((label) => `${label.marker}: ${label.acceptedAnswers?.[0]}`)
        : null;
    case "fill_in_blanks": {
      const lines = blankOrder(question).map((id, index) => {
        const accepted = byId(question.blanks, id)?.acceptedAnswers?.[0];
        return accepted ? `(${index + 1}) ${accepted}` : null;
      });
      return lines.every((line) => line !== null) ? (lines as string[]) : null;
    }
    case "descriptive":
      return null;
  }
}

export function questionOutcome(question: StoredQuestion, marked: AttemptAnswerRow | undefined): QuestionOutcome {
  if (!marked || marked.gradingStatus === "pending" || marked.pointsAwarded === null) {
    return { kind: "awaiting_marking" };
  }
  if (question.type === "descriptive") {
    return { kind: "points", pointsAwarded: marked.pointsAwarded, maxPoints: marked.maxPoints };
  }
  if (marked.result) return { kind: "result", result: marked.result };
  if (marked.pointsAwarded >= marked.maxPoints) return { kind: "result", result: "correct" };
  return { kind: "result", result: marked.pointsAwarded > 0 ? "partially_correct" : "incorrect" };
}

export function buildResultView(
  level: ResultVisibility,
  questions: StoredQuestion[],
  marked: AttemptAnswerRow[],
): ResultView {
  if (level === "nothing" || level === "score_only") return { level };
  const byQuestion = new Map(marked.map((row) => [row.questionId, row]));
  const rows = questions.map((question, index) => ({
    question,
    row: byQuestion.get(question.id),
    number: index + 1,
  }));
  if (level === "score_and_results") {
    return {
      level,
      questions: rows.map(({ question, row, number }) => ({ number, outcome: questionOutcome(question, row) })),
    };
  }
  return {
    level,
    questions: rows.map(
      ({ question, row, number }): AnsweredRow => ({
        number,
        outcome: questionOutcome(question, row),
        prompt: promptText(question),
        yourAnswer: answerLines(question, row?.answer ?? null),
        correctAnswer: correctLines(question),
      }),
    ),
  };
}
