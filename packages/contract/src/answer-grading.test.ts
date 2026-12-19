import { describe, expect, it } from "vitest";
import { type GradingItem, type GradingResult, gradingResultProblems, type StoredQuestion } from "./index.ts";

const common = {
  fromAiQuestionId: null,
  sourceNumber: null,
  answerBasis: "answer_key" as const,
  contextId: null,
  sourceRefs: [],
  explanation: null,
  editedAfterDraft: false,
  image: null,
};

const written: StoredQuestion = {
  ...common,
  id: "q7",
  type: "descriptive",
  prompt: "Define photosynthesis.",
  points: 2,
  length: "short",
  rubric: [
    { criterion: "Light energy", description: "Mentions light", maxPoints: 1 },
    { criterion: "Inputs and product", description: "Names them", maxPoints: 1 },
  ],
  modelAnswer: null,
  suggestedWordRange: null,
};

const blanks: StoredQuestion = {
  ...common,
  id: "q5",
  type: "fill_in_blanks",
  prompt: "Plants take in [[b1]] and give out [[b2]].",
  points: 2,
  blanks: [
    { id: "b1", acceptedAnswers: ["carbon dioxide"] },
    { id: "b2", acceptedAnswers: ["oxygen"] },
  ],
  wordBank: null,
};

const writtenItem: GradingItem = {
  questionId: "q7",
  question: written,
  context: null,
  answer: { kind: "text", text: "Plants use sunlight" },
};
const blanksItem: GradingItem = {
  questionId: "q5",
  question: blanks,
  context: null,
  answer: { kind: "parts", parts: [{ id: "b2", text: "O2" }] },
};

const writtenResult = (overrides: Partial<Extract<GradingResult, { kind: "descriptive" }>> = {}): GradingResult => ({
  questionId: "q7",
  kind: "descriptive",
  transcription: null,
  criteria: [
    { criterion: "light energy", pointsAwarded: 1, feedback: "Good." },
    { criterion: "Inputs and product", pointsAwarded: 0.5, feedback: "Partly." },
  ],
  overallFeedback: "A good start.",
  needsReview: false,
  reviewReason: null,
  ...overrides,
});

describe("checking an AI mark against its item", () => {
  it("accepts a mark that follows the rubric, ignoring case in criterion names", () => {
    expect(gradingResultProblems(writtenResult(), writtenItem)).toEqual([]);
  });

  it("rejects the wrong kind, missing or renamed criteria, too many points and an unexplained review", () => {
    expect(gradingResultProblems({ ...blanksResult(), questionId: "q7" }, writtenItem)).toEqual([
      'kind must be "descriptive" for this question',
    ]);
    expect(
      gradingResultProblems(
        writtenResult({
          criteria: [{ criterion: "Spelling", pointsAwarded: 3, feedback: "Hmm." }],
          needsReview: true,
        }),
        writtenItem,
      ),
    ).toEqual([
      "criteria must have exactly 2 entries, one per rubric criterion in order",
      'criteria[0].criterion must be "Light energy"',
      "criteria[0].pointsAwarded must be at most 1",
      "reviewReason is required when needsReview is true",
    ]);
  });

  it("needs exactly one result per label or blank sent", () => {
    expect(gradingResultProblems(blanksResult(), blanksItem)).toEqual([]);
    expect(
      gradingResultProblems(
        blanksResult([
          { id: "b1", isCorrect: true, reasoning: "Not sent." },
          { id: "b1", isCorrect: true, reasoning: "Twice." },
        ]),
        blanksItem,
      ),
    ).toEqual([
      'parts must include "b2"',
      'parts has "b1", which wasn\'t sent',
      'parts has "b1", which wasn\'t sent',
      "each part must appear once",
    ]);
  });
});

function blanksResult(
  parts: { id: string; isCorrect: boolean; reasoning: string }[] = [{ id: "b2", isCorrect: true, reasoning: "O2." }],
): GradingResult {
  return { questionId: "q5", kind: "fill_in_blanks", parts };
}
