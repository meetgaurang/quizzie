import { describe, expect, it } from "vitest";
import { buildEvaluationFile } from "./evaluation";
import { quizzes } from "./load";
import { markAnswer } from "./marking";
import type { Question, QuestionOf, Quiz } from "./schema";
import { toAnswerFreeView } from "./view";

function quiz(id: string): Quiz {
  const found = quizzes.find((q) => q.quizId === id);
  if (!found) throw new Error(`Missing quiz ${id}`);
  return found;
}

function question<T extends Question["type"]>(quizId: string, questionId: string, type: T): QuestionOf<T> {
  const found = quiz(quizId).questions.find((q) => q.id === questionId);
  if (!found || found.type !== type) throw new Error(`Missing ${type} question ${questionId}`);
  return found as QuestionOf<T>;
}

describe("example quizzes", () => {
  it("all load and pass the schema", () => {
    expect(quizzes.map((q) => q.quizId).sort()).toEqual(["photosynthesis-basics", "shapes-and-fractions", "water-cycle"]);
  });

  it("cover all nine question types", () => {
    const types = new Set(quizzes.flatMap((q) => q.questions.map((question) => question.type)));
    expect(types.size).toBe(9);
  });

  it("never put answer fields in the answer-free view", () => {
    const answerFields = [
      "correctOptionId",
      "correctOptionIds",
      "correctAnswer",
      "acceptedAnswers",
      "correctPairs",
      "correctOrder",
      "rubric",
      "modelAnswer",
      "explanation",
      "evaluation",
      "sourceNumber",
    ];
    for (const q of quizzes) {
      const json = JSON.stringify(toAnswerFreeView(q));
      for (const field of answerFields) expect(json).not.toContain(`"${field}"`);
    }
  });

  it("never show an ordering question already in the correct order", () => {
    for (const q of quizzes) {
      for (const viewQuestion of toAnswerFreeView(q).questions) {
        if (viewQuestion.type !== "ordering") continue;
        const original = q.questions.find((orig) => orig.id === viewQuestion.id);
        if (original?.type !== "ordering") throw new Error("ordering mismatch");
        expect(viewQuestion.items.map((i) => i.id)).not.toEqual(original.correctOrder);
      }
    }
  });
});

describe("marking", () => {
  it("multi-select: exact set, some correct, picking everything", () => {
    const q = question("photosynthesis-basics", "q2", "multi_select");
    expect(markAnswer(q, { type: "multi_select", optionIds: ["a", "b", "c"] })).toMatchObject({ result: "correct", pointsAwarded: 1 });
    expect(markAnswer(q, { type: "multi_select", optionIds: ["a", "d"] })).toMatchObject({ result: "partially_correct", pointsAwarded: 0.5 });
    expect(markAnswer(q, { type: "multi_select", optionIds: ["a", "b", "c", "d", "e"] })).toMatchObject({ result: "incorrect", pointsAwarded: 0 });
    expect(markAnswer(q, { type: "multi_select", optionIds: ["d", "e"] })).toMatchObject({ result: "incorrect", pointsAwarded: 0 });
  });

  it("matching earns a share per correct pair", () => {
    const q = question("water-cycle", "q2", "matching");
    const marking = markAnswer(q, {
      type: "matching",
      pairs: [
        { leftId: "l1", rightId: "r2" },
        { leftId: "l2", rightId: "r1" },
        { leftId: "l3", rightId: "r4" },
      ],
    });
    expect(marking).toMatchObject({ status: "graded", result: "partially_correct", pointsAwarded: 2 });
  });

  it("ordering earns a share per item in place, rounded to two decimals", () => {
    const q = question("shapes-and-fractions", "q5", "ordering");
    expect(markAnswer(q, { type: "ordering", order: ["i2", "i4", "i1", "i3"] })).toMatchObject({ result: "correct", pointsAwarded: 2 });
    expect(markAnswer(q, { type: "ordering", order: ["i2", "i1", "i4", "i3"] })).toMatchObject({ result: "partially_correct", pointsAwarded: 1 });
    expect(markAnswer(q, { type: "ordering", order: ["i1", "i2", "i3", "i4"] })).toMatchObject({ result: "incorrect", pointsAwarded: 0 });
  });

  it("short answer: match ignores case and spaces, otherwise AI or wrong", () => {
    const aiAllowed = question("photosynthesis-basics", "q4", "short_answer");
    expect(markAnswer(aiAllowed, { type: "short_answer", text: "  Chlorophyll " })).toMatchObject({ result: "correct" });
    expect(markAnswer(aiAllowed, { type: "short_answer", text: "chlorophyl" })).toMatchObject({ status: "needs_ai", pointsAwarded: null });
    const acceptedOnly = question("water-cycle", "q4", "short_answer");
    expect(markAnswer(acceptedOnly, { type: "short_answer", text: "July" })).toMatchObject({ status: "graded", result: "incorrect" });
  });

  it("labels: unmatched typed labels wait for AI, empty ones are wrong", () => {
    const q = question("photosynthesis-basics", "q6", "diagram_labelling");
    const marking = markAnswer(q, {
      type: "diagram_labelling",
      labels: [
        { id: "A", text: "Flower" },
        { id: "B", text: "leafs" },
        { id: "C", text: "stem" },
      ],
    });
    expect(marking.status).toBe("needs_ai");
    expect(marking.parts).toEqual([
      { id: "A", correct: true },
      { id: "B", correct: null },
      { id: "C", correct: true },
      { id: "D", correct: false },
    ]);
  });

  it("blanks with a word bank are marked exactly, never by AI", () => {
    const q = question("photosynthesis-basics", "q5", "fill_in_blanks");
    const marking = markAnswer(q, {
      type: "fill_in_blanks",
      blanks: [
        { id: "b1", text: "carbon dioxide" },
        { id: "b2", text: "nitrogen" },
      ],
    });
    expect(marking).toMatchObject({ status: "graded", result: "partially_correct", pointsAwarded: 1 });
  });

  it("descriptive answers wait for AI unless blank", () => {
    const q = question("photosynthesis-basics", "q7", "descriptive");
    expect(markAnswer(q, { type: "descriptive", kind: "text", text: "Plants use light to make food." })).toMatchObject({ status: "needs_ai" });
    expect(markAnswer(q, null)).toMatchObject({ status: "graded", pointsAwarded: 0 });
  });
});

describe("evaluation file", () => {
  it("puts every answer that needs AI into one contract B request for the attempt", () => {
    const file = buildEvaluationFile(
      quiz("photosynthesis-basics"),
      {
        q4: { type: "short_answer", text: "chlorophyl" },
        q6: { type: "diagram_labelling", labels: [{ id: "A", text: "flower" }, { id: "B", text: "leafs" }] },
        q7: { type: "descriptive", kind: "text", text: "Plants use light to make food." },
        q1: { type: "single_choice", optionId: "b" },
      },
      new Date("2026-12-02T10:00:00Z"),
      new Date("2026-12-02T10:05:00Z"),
      "test-attempt",
    );
    const items = file.aiGradingRequest?.items ?? [];
    expect(file.aiGradingRequest?.contractVersion).toBe("1");
    expect(file.aiGradingRequest?.gradingContext).toEqual({
      level: { ages: { min: 12, max: 13 }, label: "Year 7", curriculum: "Australian Curriculum" },
    });
    expect(items.map((item) => item.questionId)).toEqual(["q4", "q6", "q7"]);
    expect(items.find((item) => item.questionId === "q6")?.answer).toEqual({
      kind: "parts",
      parts: [{ id: "B", text: "leafs" }],
    });
    expect(file.summary).toMatchObject({ totalQuestions: 7, questionsAwaitingAi: 3, pointsAwardedSoFar: 1, unanswered: 3 });
  });

  it("has no AI request when everything was marked in the browser", () => {
    const file = buildEvaluationFile(
      quiz("photosynthesis-basics"),
      { q1: { type: "single_choice", optionId: "b" } },
      new Date("2026-12-02T10:00:00Z"),
      new Date("2026-12-02T10:05:00Z"),
      "test-attempt",
    );
    expect(file.aiGradingRequest).toBeNull();
  });
});
