import { z } from "zod";
import { answerSchema } from "./answers.ts";
import { idSchema, MAX_QUESTIONS_HARD_LIMIT, rubricCriterionSchema } from "./question-shapes.ts";
import { answerFreeViewSchema } from "./quiz-views.ts";

export const ATTEMPT_STATUSES = ["in_progress", "submitted"] as const;
export const GRADED_BY = ["automatic", "accepted_answer", "ai", "parent"] as const;
export type GradedBy = (typeof GRADED_BY)[number];
export const GRADING_STATUSES = ["graded", "pending"] as const;
export type GradingStatus = (typeof GRADING_STATUSES)[number];
export const QUESTION_RESULTS = ["correct", "partially_correct", "incorrect"] as const;
export type QuestionResult = (typeof QUESTION_RESULTS)[number];

const instant = z.iso.datetime({ offset: true });

export const submissionSchema = z.object({
  answers: z.array(z.object({ questionId: idSchema, answer: answerSchema.nullable() })).max(MAX_QUESTIONS_HARD_LIMIT),
});
export type Submission = z.infer<typeof submissionSchema>;

export const inProgressAttemptSchema = z.object({
  status: z.literal("in_progress"),
  attemptId: z.uuid(),
  startedAt: instant,
});
export type InProgressAttempt = z.infer<typeof inProgressAttemptSchema>;

export const marksSchema = z.object({
  score: z.number().nonnegative().nullable(),
  maxScore: z.number().nonnegative(),
  awaitingMarking: z.boolean(),
  aiMarking: z.boolean(),
});
export type Marks = z.infer<typeof marksSchema>;

export const submittedAttemptSchema = z.object({
  status: z.literal("submitted"),
  attemptId: z.uuid(),
  startedAt: instant,
  submittedAt: instant,
  marks: marksSchema.nullable(),
});
export type SubmittedAttempt = z.infer<typeof submittedAttemptSchema>;

export const attemptStateSchema = z.discriminatedUnion("status", [inProgressAttemptSchema, submittedAttemptSchema]);
export type AttemptState = z.infer<typeof attemptStateSchema>;

export const questionOutcomeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("result"), result: z.enum(QUESTION_RESULTS) }),
  z.object({ kind: z.literal("points"), pointsAwarded: z.number().nonnegative(), maxPoints: z.number().positive() }),
  z.object({ kind: z.literal("awaiting_marking") }),
]);
export type QuestionOutcome = z.infer<typeof questionOutcomeSchema>;

const resultRowSchema = z.object({ number: z.number().int().positive(), outcome: questionOutcomeSchema });
const answerLines = z.array(z.string()).min(1).nullable();
const answeredRowSchema = resultRowSchema.extend({
  prompt: z.string(),
  yourAnswer: answerLines,
  correctAnswer: answerLines,
});
export type AnsweredRow = z.infer<typeof answeredRowSchema>;

export const resultViewSchema = z.discriminatedUnion("level", [
  z.object({ level: z.literal("nothing") }),
  z.object({ level: z.literal("score_only") }),
  z.object({ level: z.literal("score_and_results"), questions: z.array(resultRowSchema) }),
  z.object({ level: z.literal("score_results_and_answers"), questions: z.array(answeredRowSchema) }),
]);
export type ResultView = z.infer<typeof resultViewSchema>;

export const attemptResultSchema = z.object({ attempt: submittedAttemptSchema, result: resultViewSchema });
export type AttemptResult = z.infer<typeof attemptResultSchema>;

export const childQuizSchema = z.object({
  view: answerFreeViewSchema,
  attempt: attemptStateSchema.nullable(),
  result: resultViewSchema.nullable(),
  earlier: z.array(attemptResultSchema),
  timeZone: z.string().nullable(),
});
export type ChildQuiz = z.infer<typeof childQuizSchema>;

export const startedAttemptSchema = z.object({ view: answerFreeViewSchema, attempt: inProgressAttemptSchema });
export type StartedAttempt = z.infer<typeof startedAttemptSchema>;

export const submittedAttemptResponseSchema = attemptResultSchema.extend({
  earlier: z.array(attemptResultSchema),
  timeZone: z.string().nullable(),
});
export type SubmittedAttemptResponse = z.infer<typeof submittedAttemptResponseSchema>;

export const markInputSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("right_or_wrong"), right: z.boolean() }),
  z.object({ kind: z.literal("parts"), rightPartIds: z.array(idSchema).max(MAX_QUESTIONS_HARD_LIMIT) }),
  z.object({
    kind: z.literal("rubric"),
    criterionPoints: z.array(z.number().nonnegative().max(100)).min(1).max(MAX_QUESTIONS_HARD_LIMIT),
  }),
]);
export type MarkInput = z.infer<typeof markInputSchema>;

export const markPartSchema = z.object({ id: idSchema, label: z.string(), text: z.string(), matched: z.boolean() });
export type MarkPart = z.infer<typeof markPartSchema>;

export const markFormSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("right_or_wrong") }),
  z.object({ kind: z.literal("parts"), parts: z.array(markPartSchema).min(1) }),
  z.object({ kind: z.literal("rubric"), criteria: z.array(rubricCriterionSchema).min(1) }),
]);
export type MarkForm = z.infer<typeof markFormSchema>;

export const aiCommentSchema = z.object({ label: z.string().nullable(), text: z.string() });
export type AiComment = z.infer<typeof aiCommentSchema>;

export const aiNotesSchema = z.object({
  mark: markInputSchema.nullable(),
  comments: z.array(aiCommentSchema),
  waitingBecause: z.string().nullable(),
});
export type AiNotes = z.infer<typeof aiNotesSchema>;

export const parentMarkingSchema = z.discriminatedUnion("by", [
  z.object({ by: z.literal("automatic") }),
  z.object({ by: z.literal("ai_marking") }),
  z.object({ by: z.literal("ai"), form: markFormSchema, mark: markInputSchema, ai: aiNotesSchema }),
  z.object({
    by: z.literal("you"),
    form: markFormSchema,
    mark: markInputSchema.nullable(),
    ai: aiNotesSchema.nullable(),
  }),
]);
export type ParentMarking = z.infer<typeof parentMarkingSchema>;

export const parentResultRowSchema = answeredRowSchema.extend({
  questionId: idSchema,
  maxPoints: z.number().nonnegative(),
  marking: parentMarkingSchema,
});
export type ParentResultRow = z.infer<typeof parentResultRowSchema>;

export const parentAttemptSchema = z.object({
  attemptId: z.uuid(),
  attemptNumber: z.number().int().positive(),
  startedAt: instant,
  submittedAt: instant,
  marks: marksSchema,
  toMark: z.number().int().nonnegative(),
  questions: z.array(parentResultRowSchema),
});
export type ParentAttempt = z.infer<typeof parentAttemptSchema>;

export const childResultsResponseSchema = z.object({ attempts: z.array(parentAttemptSchema) });
export type ChildResultsResponse = z.infer<typeof childResultsResponseSchema>;
