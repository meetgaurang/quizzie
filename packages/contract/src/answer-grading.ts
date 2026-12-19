import { z } from "zod";
import { quizLevelSchema } from "./level.ts";
import { idSchema, type RubricCriterion } from "./question-shapes.ts";
import { type StoredQuestionOf, storedContextSchema, storedQuestionSchema } from "./quiz.ts";
import { CONTRACT_VERSION } from "./quiz-extraction.ts";

export const AI_GRADED_TYPES = ["short_answer", "diagram_labelling", "fill_in_blanks", "descriptive"] as const;
export type AiGradedType = (typeof AI_GRADED_TYPES)[number];

export function rubricFor(question: StoredQuestionOf<"descriptive">, maxPoints: number): RubricCriterion[] {
  return question.rubric ?? [{ criterion: "Points", description: "The whole answer", maxPoints }];
}

export const gradingAnswerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("text"), text: z.string() }),
  z.object({ kind: z.literal("parts"), parts: z.array(z.object({ id: idSchema, text: z.string() })).min(1) }),
]);
export type GradingAnswer = z.infer<typeof gradingAnswerSchema>;

export const gradingItemSchema = z.object({
  questionId: idSchema,
  question: storedQuestionSchema.refine((question) => (AI_GRADED_TYPES as readonly string[]).includes(question.type), {
    message: "Only short answers, labels, blanks and written answers are graded by AI",
  }),
  context: storedContextSchema.nullable(),
  answer: gradingAnswerSchema,
});
export type GradingItem = z.infer<typeof gradingItemSchema>;

export const gradingRequestSchema = z.object({
  contractVersion: z.literal(CONTRACT_VERSION),
  gradingContext: z.object({ level: quizLevelSchema.nullable() }),
  items: z
    .array(gradingItemSchema)
    .min(1)
    .refine((items) => new Set(items.map((item) => item.questionId)).size === items.length, {
      message: "Each questionId must be unique",
    }),
});
export type GradingRequest = z.infer<typeof gradingRequestSchema>;

const explanation = z.string().min(1);

export const shortAnswerGradingSchema = z.object({
  questionId: idSchema,
  kind: z.literal("short_answer"),
  isCorrect: z.boolean(),
  reasoning: explanation,
});

export const partsGradingSchema = z.object({
  questionId: idSchema,
  kind: z.enum(["diagram_labelling", "fill_in_blanks"]),
  parts: z.array(z.object({ id: idSchema, isCorrect: z.boolean(), reasoning: explanation })).min(1),
});

export const descriptiveGradingSchema = z.object({
  questionId: idSchema,
  kind: z.literal("descriptive"),
  transcription: z.string().nullable(),
  criteria: z
    .array(z.object({ criterion: explanation, pointsAwarded: z.number().min(0), feedback: explanation }))
    .min(1),
  overallFeedback: explanation,
  needsReview: z.boolean(),
  reviewReason: explanation.nullable(),
});

export const gradingResultSchema = z.union([shortAnswerGradingSchema, partsGradingSchema, descriptiveGradingSchema]);
export type GradingResult = z.infer<typeof gradingResultSchema>;

export const gradingResponseShape = z.object({
  contractVersion: z.literal(CONTRACT_VERSION),
  results: z.array(gradingResultSchema),
});
export type GradingResponse = z.infer<typeof gradingResponseShape>;

function sameName(a: string, b: string): boolean {
  const plain = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();
  return plain(a) === plain(b);
}

export function gradingResultProblems(result: GradingResult, item: GradingItem): string[] {
  const { question, answer } = item;
  if (result.kind !== question.type) return [`kind must be "${question.type}" for this question`];
  if (result.kind === "short_answer") return [];
  if (result.kind === "descriptive") {
    if (question.type !== "descriptive") return [];
    const rubric = question.rubric ?? [];
    const problems: string[] = [];
    if (result.criteria.length !== rubric.length) {
      problems.push(`criteria must have exactly ${rubric.length} entries, one per rubric criterion in order`);
    }
    result.criteria.forEach((given, index) => {
      const expected = rubric[index];
      if (!expected) return;
      if (!sameName(given.criterion, expected.criterion)) {
        problems.push(`criteria[${index}].criterion must be "${expected.criterion}"`);
      }
      if (given.pointsAwarded > expected.maxPoints) {
        problems.push(`criteria[${index}].pointsAwarded must be at most ${expected.maxPoints}`);
      }
    });
    if (result.needsReview && result.reviewReason === null)
      problems.push("reviewReason is required when needsReview is true");
    return problems;
  }
  const sent = answer.kind === "parts" ? answer.parts.map((part) => part.id) : [];
  const given = result.parts.map((part) => part.id);
  const missing = sent.filter((id) => !given.includes(id));
  const unknown = given.filter((id) => !sent.includes(id));
  const problems = [
    ...missing.map((id) => `parts must include "${id}"`),
    ...unknown.map((id) => `parts has "${id}", which wasn't sent`),
  ];
  if (new Set(given).size !== given.length) problems.push("each part must appear once");
  return problems;
}

export const aiGradeSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("graded"), result: gradingResultSchema }),
  z.object({ status: z.literal("failed"), reason: z.string().min(1) }),
]);
export type AiGrade = z.infer<typeof aiGradeSchema>;
