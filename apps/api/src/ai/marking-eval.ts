import {
  CONTRACT_VERSION,
  type ExtractionResponse,
  type GradingItem,
  type GradingRequest,
  type GradingResult,
  gradingRequestSchema,
  idSchema,
  rubricFor,
} from "@quizzie/contract";
import { z } from "zod";
import { toQuizContent } from "../quizzes.ts";

const expectationSchema = z.union([
  z.object({ correct: z.boolean() }).strict(),
  z.object({ parts: z.record(z.string(), z.boolean()) }).strict(),
  z.object({ points: z.tuple([z.number().min(0), z.number().min(0)]), needsReview: z.boolean().nullable() }).strict(),
]);

const answerCaseSchema = z.object({
  id: idSchema,
  question: idSchema,
  text: z.string().optional(),
  parts: z.record(z.string(), z.string()).optional(),
  expect: expectationSchema,
});
export type AnswerCase = z.infer<typeof answerCaseSchema>;

export const markingCasesSchema = z.object({
  about: z.string().optional(),
  quizzes: z.array(z.object({ sample: z.string().min(1), answers: z.array(answerCaseSchema).min(1) })).min(1),
});

export type MarkingQuiz = { sample: string; request: GradingRequest; cases: AnswerCase[] };

export type Decision = { key: string; kind: "mark" | "flag"; expected: string; got: string | null; agreed: boolean };

function itemFor(sample: string, response: ExtractionResponse, answer: AnswerCase): GradingItem {
  const content = toQuizContent(response);
  const question = content.questions.find((candidate) => candidate.id === answer.question);
  if (!question) throw new Error(`${sample}: ${answer.id} answers ${answer.question}, which isn't in the quiz`);
  const context = content.contexts.find((candidate) => candidate.id === question.contextId) ?? null;
  const base = { questionId: answer.id, context };
  const { expect } = answer;
  if (question.type === "short_answer" && answer.text !== undefined && "correct" in expect) {
    return { ...base, question: { ...question, id: answer.id }, answer: { kind: "text", text: answer.text } };
  }
  if (question.type === "descriptive" && answer.text !== undefined && "points" in expect) {
    const rubric = rubricFor(question, question.points ?? 0);
    return { ...base, question: { ...question, id: answer.id, rubric }, answer: { kind: "text", text: answer.text } };
  }
  if (
    (question.type === "fill_in_blanks" || question.type === "diagram_labelling") &&
    answer.parts !== undefined &&
    "parts" in expect
  ) {
    const given = Object.keys(answer.parts).sort().join(",");
    if (given !== Object.keys(expect.parts).sort().join(",")) {
      throw new Error(`${sample}: ${answer.id} must expect a mark for exactly the parts it answers`);
    }
    const parts = Object.entries(answer.parts).map(([id, text]) => ({ id, text }));
    return { ...base, question: { ...question, id: answer.id }, answer: { kind: "parts", parts } };
  }
  throw new Error(`${sample}: ${answer.id} doesn't fit ${answer.question}, a ${question.type} question`);
}

export function buildMarkingQuiz(sample: string, response: ExtractionResponse, cases: AnswerCase[]): MarkingQuiz {
  const request = gradingRequestSchema.parse({
    contractVersion: CONTRACT_VERSION,
    gradingContext: { level: response.level },
    items: cases.map((answer) => itemFor(sample, response, answer)),
  });
  return { sample, request, cases };
}

const rightOrWrong = (value: boolean) => (value ? "right" : "wrong");
const flagged = (value: boolean) => (value ? "flagged" : "not flagged");

function mark(key: string, expected: string, got: string | null): Decision {
  return { key, kind: "mark", expected, got, agreed: got === expected };
}

export function decisionsFor(answer: AnswerCase, result: GradingResult | undefined): Decision[] {
  const { expect } = answer;
  if ("correct" in expect) {
    const got = result?.kind === "short_answer" ? rightOrWrong(result.isCorrect) : null;
    return [mark(answer.id, rightOrWrong(expect.correct), got)];
  }
  if ("parts" in expect) {
    const parts = result?.kind === "fill_in_blanks" || result?.kind === "diagram_labelling" ? result.parts : [];
    return Object.entries(expect.parts).map(([id, wanted]) => {
      const part = parts.find((candidate) => candidate.id === id);
      return mark(`${answer.id} ${id}`, rightOrWrong(wanted), part ? rightOrWrong(part.isCorrect) : null);
    });
  }
  const written = result?.kind === "descriptive" ? result : null;
  const total = written
    ? Math.round(written.criteria.reduce((sum, criterion) => sum + criterion.pointsAwarded, 0) * 100) / 100
    : null;
  const [min, max] = expect.points;
  const decisions: Decision[] = [
    {
      key: answer.id,
      kind: "mark",
      expected: min === max ? `${min}` : `${min} to ${max}`,
      got: total === null ? null : `${total}`,
      agreed: total !== null && total >= min && total <= max,
    },
  ];
  if (expect.needsReview !== null) {
    decisions.push({
      key: `${answer.id} flag`,
      kind: "flag",
      expected: flagged(expect.needsReview),
      got: written ? flagged(written.needsReview) : null,
      agreed: written?.needsReview === expect.needsReview,
    });
  }
  return decisions;
}
