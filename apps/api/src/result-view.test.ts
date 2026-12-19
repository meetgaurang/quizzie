import type { StoredQuestion } from "@quizzie/contract";
import { describe, expect, it } from "vitest";
import type { AttemptAnswerRow } from "./db/schema.ts";
import { answerLines, buildResultView, correctLines, promptText, questionOutcome } from "./result-view.ts";

const common = {
  fromAiQuestionId: null,
  sourceNumber: null,
  answerBasis: "manual_entry" as const,
  prompt: "Question",
  contextId: null,
  sourceRefs: [],
  explanation: null,
  editedAfterDraft: false,
  image: null,
};

const choice = (id: string) => ({ id, text: id.toUpperCase(), image: null });

const single = {
  ...common,
  id: "single",
  type: "single_choice",
  points: 2,
  options: [choice("a"), choice("b")],
  correctOptionId: "b",
} satisfies StoredQuestion;
const multi = {
  ...common,
  id: "multi",
  type: "multi_select",
  points: 2,
  options: [choice("a"), choice("b"), choice("c"), choice("d")],
  correctOptionIds: ["a", "b"],
} satisfies StoredQuestion;
const matching = {
  ...common,
  id: "matching",
  type: "matching",
  points: 2,
  leftItems: [choice("l1"), choice("l2"), choice("l3"), choice("l4")],
  rightItems: [choice("r1"), choice("r2"), choice("r3"), choice("r4")],
  correctPairs: [
    { leftId: "l1", rightId: "r1" },
    { leftId: "l2", rightId: "r2" },
    { leftId: "l3", rightId: "r3" },
    { leftId: "l4", rightId: "r4" },
  ],
} satisfies StoredQuestion;
const ordering = {
  ...common,
  id: "ordering",
  type: "ordering",
  points: 3,
  items: [choice("x"), choice("y"), choice("z")],
  correctOrder: ["x", "y", "z"],
} satisfies StoredQuestion;
const short = {
  ...common,
  id: "short",
  type: "short_answer",
  points: 1,
  acceptedAnswers: ["Evaporation", "evaporating"],
} satisfies StoredQuestion;
const blanks = {
  ...common,
  id: "blanks",
  type: "fill_in_blanks",
  prompt: "The [[b1]] warms the sea and clouds bring [[b2]].",
  points: 2,
  blanks: [
    { id: "b1", acceptedAnswers: ["sun"] },
    { id: "b2", acceptedAnswers: ["rain"] },
  ],
  wordBank: null,
} satisfies StoredQuestion;
const written = {
  ...common,
  id: "written",
  type: "descriptive",
  points: 5,
  length: "short",
  rubric: [{ criterion: "Idea", description: "Explains it", maxPoints: 5 }],
  modelAnswer: null,
  suggestedWordRange: null,
} satisfies StoredQuestion;

const graded = (questionId: string, pointsAwarded: number, maxPoints: number): AttemptAnswerRow => ({
  attemptId: "00000000-0000-4000-8000-000000000000",
  questionId,
  answer: null,
  gradedBy: "automatic",
  gradingStatus: "graded",
  result: null,
  pointsAwarded,
  maxPoints,
  parentMark: null,
  aiGrade: null,
});

describe("result view", () => {
  it("writes the child's answer and the correct answer as lines of text", () => {
    expect(answerLines(single, { type: "single_choice", optionId: "a" })).toEqual(["A"]);
    expect(correctLines(single)).toEqual(["B"]);
    expect(answerLines(multi, { type: "multi_select", optionIds: ["c", "a"] })).toEqual(["A", "C"]);
    expect(correctLines(multi)).toEqual(["A", "B"]);
    expect(answerLines(matching, { type: "matching", pairs: [{ leftId: "l2", rightId: "r1" }] })).toEqual([
      "L1 → Not matched",
      "L2 → R1",
      "L3 → Not matched",
      "L4 → Not matched",
    ]);
    expect(correctLines(matching)?.[0]).toBe("L1 → R1");
    expect(answerLines(ordering, { type: "ordering", order: ["z", "x", "y"] })).toEqual(["1. Z", "2. X", "3. Y"]);
    expect(correctLines(short)).toEqual(["Evaporation"]);
    expect(correctLines(written)).toBeNull();
  });

  it("treats a blank or missing answer as not answered", () => {
    expect(answerLines(single, null)).toBeNull();
    expect(answerLines(short, { type: "short_answer", text: "  " })).toBeNull();
    expect(answerLines(blanks, { type: "fill_in_blanks", blanks: [{ id: "b1", text: "" }] })).toBeNull();
    expect(answerLines(written, { type: "descriptive", kind: "text", text: "" })).toBeNull();
  });

  it("shows an untouched ordering question in the order it was shown, as it was marked", () => {
    expect(answerLines(ordering, null)).toEqual(["1. Z", "2. Y", "3. X"]);
  });

  it("numbers the blanks in the prompt and in the answers", () => {
    expect(promptText(blanks)).toBe("The (1)\u00a0____ warms the sea and clouds bring (2)\u00a0____.");
    expect(answerLines(blanks, { type: "fill_in_blanks", blanks: [{ id: "b2", text: "snow" }] })).toEqual([
      "(1) Not answered",
      "(2) snow",
    ]);
    expect(correctLines(blanks)).toEqual(["(1) sun", "(2) rain"]);
  });

  it("shows points for written answers and waits for pending marks", () => {
    expect(questionOutcome(written, graded("written", 3, 5))).toEqual({
      kind: "points",
      pointsAwarded: 3,
      maxPoints: 5,
    });
    expect(questionOutcome(single, graded("single", 0, 2))).toEqual({ kind: "result", result: "incorrect" });
    expect(
      questionOutcome(written, { ...graded("written", 0, 5), gradingStatus: "pending", pointsAwarded: null }),
    ).toEqual({ kind: "awaiting_marking" });
  });

  it("only includes what each level allows", () => {
    const questions = [single, written];
    const marked = [graded("single", 2, 2), graded("written", 4, 5)];
    expect(buildResultView("nothing", questions, marked)).toEqual({ level: "nothing" });
    expect(buildResultView("score_only", questions, marked)).toEqual({ level: "score_only" });
    expect(buildResultView("score_and_results", questions, marked)).toEqual({
      level: "score_and_results",
      questions: [
        { number: 1, outcome: { kind: "result", result: "correct" } },
        { number: 2, outcome: { kind: "points", pointsAwarded: 4, maxPoints: 5 } },
      ],
    });
    const full = buildResultView("score_results_and_answers", questions, marked);
    expect(full.level === "score_results_and_answers" && full.questions[0]).toMatchObject({
      prompt: "Question",
      yourAnswer: null,
      correctAnswer: ["B"],
    });
  });
});
