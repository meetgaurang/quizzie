import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  type ExtractionResponse,
  extractionResponseSchema,
  numberingGaps,
  type StoredQuestion,
  sourcesFromAssessments,
  toAnswerFreeView,
} from "./index.ts";

const samplesDir = join(import.meta.dirname, "..", "samples");
const samples = readdirSync(samplesDir).map((file) => ({
  file,
  json: JSON.parse(readFileSync(join(samplesDir, file), "utf8")) as ExtractionResponse,
}));
const photosynthesis = samples.find((sample) => sample.file === "photosynthesis.json")?.json;
if (!photosynthesis) throw new Error("Missing photosynthesis sample");

function check(response: unknown, maxQuestions = 75) {
  const sources = sourcesFromAssessments(response as ExtractionResponse);
  return extractionResponseSchema({ sources, maxQuestions }).safeParse(response);
}

function messages(response: unknown, maxQuestions = 75): string[] {
  const result = check(response, maxQuestions);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

function withQuestion(index: number, change: (question: Record<string, unknown>) => void): unknown {
  const copy = structuredClone(photosynthesis) as unknown as { questions: Record<string, unknown>[] };
  const question = copy.questions[index];
  if (!question) throw new Error(`No question at ${index}`);
  change(question);
  return copy;
}

describe("contract A samples", () => {
  it.each(samples)("$file is a valid extraction response", ({ json }) => {
    expect(messages(json)).toEqual([]);
  });
});

describe("contract A rules", () => {
  it("needs a duration on an ok result, in whole minutes up to 300", () => {
    expect(messages({ ...photosynthesis, duration: null })).toContain("An ok result needs a duration");
    expect(check({ ...photosynthesis, duration: { minutes: 301, basis: "source" } }).success).toBe(false);
    expect(check({ ...photosynthesis, duration: { minutes: 12.5, basis: "estimated" } }).success).toBe(false);
  });

  it("rejects a correct option that isn't an option", () => {
    expect(messages(withQuestion(0, (q) => Object.assign(q, { correctOptionId: "z" })))).toContain(
      "Question q1: correctOptionId z is not an option",
    );
  });

  it("rejects answer fields on a question with answerBasis none", () => {
    expect(messages(withQuestion(0, (q) => Object.assign(q, { answerBasis: "none" })))).toContain(
      "Question q1: answerBasis is none, so every answer field must be null",
    );
  });

  it("rejects a missing answer on a question with answerBasis answer_key", () => {
    expect(messages(withQuestion(2, (q) => Object.assign(q, { correctAnswer: null })))).toContain(
      "Question q3: answerBasis is answer_key, so every answer field must be filled",
    );
  });

  it("rejects a blank missing from the prompt", () => {
    const fillIn = photosynthesis.questions.findIndex((q) => q.type === "fill_in_blanks");
    const problems = messages(withQuestion(fillIn, (q) => Object.assign(q, { prompt: "No blanks here" })));
    expect(problems.some((message) => message.includes("[[id]]"))).toBe(true);
  });

  it("rejects references to unknown sources and questions over the limit", () => {
    expect(messages(withQuestion(0, (q) => Object.assign(q, { sourceRefs: [{ sourceId: "s9", page: 1 }] })))).toContain(
      "Question q1 sourceRefs refers to unknown source s9",
    );
    expect(messages(photosynthesis, 2)).toContain("There are 6 questions; the limit is 2");
  });

  it("rejects duplicate question ids and an unused context", () => {
    const copy = structuredClone(photosynthesis);
    copy.questions[1] = { ...copy.questions[1], id: "q1" } as (typeof copy.questions)[number];
    copy.contexts.push({
      id: "c9",
      title: null,
      text: "Unused",
      image: null,
      sourceRefs: [{ sourceId: "s1", page: 1 }],
    });
    const problems = messages(copy);
    expect(problems).toContain("Question id q1 is used twice");
    expect(problems).toContain("Context c9 is not used by any question");
  });
});

describe("numbering gaps", () => {
  it("finds numbers missing between the first and last question", () => {
    expect(
      numberingGaps([{ sourceNumber: "1" }, { sourceNumber: "3(a)" }, { sourceNumber: "3(b)" }, { sourceNumber: "6" }]),
    ).toEqual([2, 4, 5]);
    expect(numberingGaps([{ sourceNumber: null }, { sourceNumber: "A" }])).toEqual([]);
  });
});

describe("answer-free view", () => {
  const ANSWER_KEYS = [
    "correctOptionId",
    "correctOptionIds",
    "correctAnswer",
    "acceptedAnswers",
    "correctPairs",
    "correctOrder",
    "rubric",
    "modelAnswer",
    "explanation",
    "answerBasis",
    "sourceRefs",
  ];

  it("leaves out every answer field", () => {
    for (const { json } of samples) {
      const questions = json.questions.map(
        (q) =>
          ({
            ...q,
            fromAiQuestionId: q.id,
            points: 1,
            editedAfterDraft: false,
            explanation: "Because",
          }) as unknown as StoredQuestion,
      );
      const view = toAnswerFreeView(
        {
          quizId: "00000000-0000-4000-8000-000000000000",
          quizVersion: 1,
          title: json.title,
          showQuestionPoints: true,
          durationMinutes: null,
          timeLimit: "none",
          contexts: json.contexts.map((context) => ({ ...context, image: null })),
          questions,
        },
        () => "/unused",
      );
      const serialized = JSON.stringify(view);
      for (const key of ANSWER_KEYS) expect(serialized).not.toContain(`"${key}"`);
      expect(view.questions).toHaveLength(json.questions.length);
    }
  });

  it("never shows ordering items already in the correct order", () => {
    const ordering = samples
      .flatMap(({ json }) => json.questions)
      .find((q) => q.type === "ordering" && q.correctOrder !== null);
    if (ordering?.type !== "ordering" || !ordering.correctOrder) throw new Error("No ordering sample");
    const correctOrder = ordering.correctOrder;
    const sorted = correctOrder.map((id) => ordering.items.find((item) => item.id === id));
    const view = toAnswerFreeView(
      {
        quizId: "00000000-0000-4000-8000-000000000000",
        quizVersion: 1,
        title: "Ordering",
        showQuestionPoints: true,
        durationMinutes: null,
        timeLimit: "none",
        contexts: [],
        questions: [
          {
            ...ordering,
            items: sorted,
            fromAiQuestionId: null,
            points: 1,
            editedAfterDraft: false,
          } as unknown as StoredQuestion,
        ],
      },
      () => "/unused",
    );
    const [question] = view.questions;
    if (question?.type !== "ordering") throw new Error("Expected ordering");
    expect(question.items.map((item) => item.id)).not.toEqual(correctOrder);
  });
});
