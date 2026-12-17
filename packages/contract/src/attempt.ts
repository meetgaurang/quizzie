import { z } from "zod";
import { answerSchema } from "./answers.ts";
import { idSchema, MAX_QUESTIONS_HARD_LIMIT } from "./question-shapes.ts";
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

export const childQuizSchema = z.object({
  view: answerFreeViewSchema,
  attempt: attemptStateSchema.nullable(),
  result: resultViewSchema.nullable(),
});
export type ChildQuiz = z.infer<typeof childQuizSchema>;

export const startedAttemptSchema = z.object({ view: answerFreeViewSchema, attempt: inProgressAttemptSchema });
export type StartedAttempt = z.infer<typeof startedAttemptSchema>;

export const submittedAttemptResponseSchema = z.object({ attempt: submittedAttemptSchema, result: resultViewSchema });
export type SubmittedAttemptResponse = z.infer<typeof submittedAttemptResponseSchema>;
