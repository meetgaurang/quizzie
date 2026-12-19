import type { StoredQuestion } from "@quizzie/contract";
import { describe, expect, it } from "vitest";
import { attemptTotals, type Marking, markQuestion, submissionProblems } from "./marking.ts";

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
const acceptedOnly: Marking = { shortAnswerEvaluation: "accepted_answers_only", descriptiveEvaluation: "ai_auto" };
const thenAi: Marking = { shortAnswerEvaluation: "accepted_answers_then_ai", descriptiveEvaluation: "manual" };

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

describe("marking", () => {
  it("gives all or nothing for a single choice", () => {
    expect(markQuestion(single, { type: "single_choice", optionId: "b" }, acceptedOnly)).toMatchObject({
      result: "correct",
      pointsAwarded: 2,
      gradedBy: "automatic",
    });
    expect(markQuestion(single, null, acceptedOnly)).toMatchObject({ result: "incorrect", pointsAwarded: 0 });
  });

  it("gives full, half or no points for a multi-select", () => {
    const mark = (optionIds: string[]) =>
      markQuestion(multi, { type: "multi_select", optionIds }, acceptedOnly).pointsAwarded;
    expect(mark(["a", "b"])).toBe(2);
    expect(mark(["a"])).toBe(1);
    expect(mark(["a", "c"])).toBe(1);
    expect(mark(["c", "d"])).toBe(0);
    expect(mark(["a", "b", "c", "d"])).toBe(0);
    expect(markQuestion(multi, null, acceptedOnly).pointsAwarded).toBe(0);
  });

  it("gives a share per correct pair", () => {
    const pairs = [
      { leftId: "l1", rightId: "r1" },
      { leftId: "l2", rightId: "r2" },
      { leftId: "l3", rightId: "r3" },
      { leftId: "l4", rightId: "r1" },
    ];
    expect(markQuestion(matching, { type: "matching", pairs }, acceptedOnly)).toMatchObject({
      result: "partially_correct",
      pointsAwarded: 1.5,
    });
  });

  it("marks an untouched ordering question in the order it was shown", () => {
    expect(markQuestion(ordering, { type: "ordering", order: ["x", "z", "y"] }, acceptedOnly).pointsAwarded).toBe(1);
    expect(markQuestion(ordering, null, acceptedOnly)).toMatchObject({ result: "partially_correct", pointsAwarded: 1 });
  });

  it("matches short answers ignoring case and spaces, and only asks the AI when the quiz says so", () => {
    expect(markQuestion(short, { type: "short_answer", text: "  EVAPORATION " }, acceptedOnly)).toMatchObject({
      result: "correct",
      gradedBy: "accepted_answer",
    });
    expect(markQuestion(short, { type: "short_answer", text: "steam" }, acceptedOnly)).toMatchObject({
      result: "incorrect",
      gradingStatus: "graded",
    });
    expect(markQuestion(short, { type: "short_answer", text: "steam" }, thenAi)).toMatchObject({
      gradingStatus: "pending",
      gradedBy: "ai",
      pointsAwarded: null,
    });
    expect(markQuestion(short, null, thenAi)).toMatchObject({ gradingStatus: "graded", pointsAwarded: 0 });
  });

  it("leaves unmatched short answers, blanks and labels to the parent when the quiz says so", () => {
    const thenParent: Marking = {
      shortAnswerEvaluation: "accepted_answers_then_parent",
      descriptiveEvaluation: "manual",
    };
    expect(markQuestion(short, { type: "short_answer", text: "steam" }, thenParent)).toMatchObject({
      gradingStatus: "pending",
      gradedBy: "parent",
    });
    expect(markQuestion(short, { type: "short_answer", text: "evaporation" }, thenParent)).toMatchObject({
      result: "correct",
      gradedBy: "accepted_answer",
    });
    expect(markQuestion(short, null, thenParent)).toMatchObject({ gradingStatus: "graded", pointsAwarded: 0 });
    const typedWrong = {
      type: "fill_in_blanks" as const,
      blanks: [
        { id: "b1", text: "Sun" },
        { id: "b2", text: "steam" },
      ],
    };
    expect(markQuestion(blanks, typedWrong, thenParent)).toMatchObject({
      gradingStatus: "pending",
      gradedBy: "parent",
    });
  });

  it("gives a share per correct blank", () => {
    const answer = {
      type: "fill_in_blanks" as const,
      blanks: [
        { id: "b1", text: "Sun" },
        { id: "b2", text: "" },
      ],
    };
    expect(markQuestion(blanks, answer, thenAi)).toMatchObject({ result: "partially_correct", pointsAwarded: 1 });
  });

  it("leaves written answers to be marked, unless they're blank", () => {
    const typed = { type: "descriptive" as const, kind: "text" as const, text: "Water heats up" };
    expect(markQuestion(written, typed, thenAi)).toMatchObject({ gradingStatus: "pending", gradedBy: "parent" });
    expect(markQuestion(written, typed, acceptedOnly)).toMatchObject({ gradingStatus: "pending", gradedBy: "ai" });
    expect(markQuestion(written, null, acceptedOnly)).toMatchObject({ gradingStatus: "graded", pointsAwarded: 0 });
  });

  it("adds up the score and notes anything waiting to be marked", () => {
    const marked = [
      markQuestion(single, { type: "single_choice", optionId: "b" }, acceptedOnly),
      markQuestion(written, { type: "descriptive", kind: "text", text: "An answer" }, acceptedOnly),
    ];
    expect(attemptTotals(marked)).toEqual({ score: 2, maxScore: 7, awaitingMarking: true, aiMarking: true });
  });
});

describe("checking a submission", () => {
  it("needs one entry per question, with answers that fit", () => {
    expect(
      submissionProblems(
        [single, multi],
        [
          { questionId: "single", answer: { type: "single_choice", optionId: "z" } },
          { questionId: "nope", answer: null },
        ],
      ),
    ).toEqual([
      "Question 1: The option doesn't belong to this question",
      "There's no question nope in this quiz",
      "Question 2 is missing; send null for a skipped question",
    ]);
    expect(
      submissionProblems([single], [{ questionId: "single", answer: { type: "true_false", value: true } }]),
    ).toEqual(["Question 1: A single_choice question can't take a true_false answer"]);
  });

  it("refuses text over its limit and photo uploads", () => {
    const long = { type: "short_answer" as const, text: "x".repeat(201) };
    const upload = { type: "descriptive" as const, kind: "upload" as const, uploadIds: ["u1"] };
    expect(submissionProblems([short], [{ questionId: "short", answer: long }])).toHaveLength(1);
    expect(submissionProblems([written], [{ questionId: "written", answer: upload }])).toEqual([
      "Question 1: Uploading a photo as an answer isn't available yet",
    ]);
  });
});
