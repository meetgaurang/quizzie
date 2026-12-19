import { readFileSync } from "node:fs";
import { extractionResponseShape, type GradingResult } from "@quizzie/contract";
import { describe, expect, it } from "vitest";
import { type AnswerCase, buildMarkingQuiz, decisionsFor, markingCasesSchema } from "./marking-eval.ts";

const root = new URL("../../../../", import.meta.url);
const readJson = (path: string) => JSON.parse(readFileSync(new URL(path, root), "utf8"));
const sample = (name: string) => extractionResponseShape.parse(readJson(`packages/contract/samples/${name}.json`));

describe("the marking test set", () => {
  it("builds a valid request for every quiz in it", () => {
    const cases = markingCasesSchema.parse(readJson("apps/api/evals/marking.json"));
    for (const { sample: name, answers } of cases.quizzes) {
      const quiz = buildMarkingQuiz(name, sample(name), answers);
      expect(quiz.request.items.map((item) => item.questionId)).toEqual(answers.map((answer) => answer.id));
    }
  });

  it("refuses an answer that doesn't fit its question", () => {
    const wrongShape: AnswerCase = { id: "a", question: "q4", parts: { b1: "x" }, expect: { parts: { b1: true } } };
    expect(() => buildMarkingQuiz("photosynthesis", sample("photosynthesis"), [wrongShape])).toThrow(
      "doesn't fit q4, a short_answer question",
    );
  });
});

describe("decisionsFor", () => {
  it("compares right or wrong, parts, points in range and flags", () => {
    const short: AnswerCase = { id: "s", question: "q4", text: "x", expect: { correct: true } };
    expect(decisionsFor(short, { questionId: "s", kind: "short_answer", isCorrect: false, reasoning: "r" })).toEqual([
      { key: "s", kind: "mark", expected: "right", got: "wrong", agreed: false },
    ]);

    const blanks: AnswerCase = {
      id: "b",
      question: "q5",
      parts: { b1: "x", b2: "y" },
      expect: { parts: { b1: true, b2: false } },
    };
    const partsResult: GradingResult = {
      questionId: "b",
      kind: "fill_in_blanks",
      parts: [{ id: "b1", isCorrect: true, reasoning: "r" }],
    };
    expect(decisionsFor(blanks, partsResult).map((decision) => [decision.key, decision.got, decision.agreed])).toEqual([
      ["b b1", "right", true],
      ["b b2", null, false],
    ]);

    const written: AnswerCase = { id: "w", question: "q7", text: "x", expect: { points: [1, 1.5], needsReview: true } };
    const writtenResult: GradingResult = {
      questionId: "w",
      kind: "descriptive",
      transcription: null,
      criteria: [
        { criterion: "A", pointsAwarded: 1, feedback: "f" },
        { criterion: "B", pointsAwarded: 0.5, feedback: "f" },
      ],
      overallFeedback: "o",
      needsReview: false,
      reviewReason: null,
    };
    expect(decisionsFor(written, writtenResult)).toEqual([
      { key: "w", kind: "mark", expected: "1 to 1.5", got: "1.5", agreed: true },
      { key: "w flag", kind: "flag", expected: "flagged", got: "not flagged", agreed: false },
    ]);
    expect(decisionsFor(written, undefined).map((decision) => decision.agreed)).toEqual([false, false]);
  });
});
