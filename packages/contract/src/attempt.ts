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

export const submittedAttemptSchema = z.object({
  status: z.literal("submitted"),
  attemptId: z.uuid(),
  startedAt: instant,
  submittedAt: instant,
  score: z.number().nonnegative().nullable(),
  maxScore: z.number().nonnegative(),
  awaitingMarking: z.boolean(),
});
export type SubmittedAttempt = z.infer<typeof submittedAttemptSchema>;

export const attemptStateSchema = z.discriminatedUnion("status", [inProgressAttemptSchema, submittedAttemptSchema]);
export type AttemptState = z.infer<typeof attemptStateSchema>;

export const childQuizSchema = z.object({ view: answerFreeViewSchema, attempt: attemptStateSchema.nullable() });
export type ChildQuiz = z.infer<typeof childQuizSchema>;

export const startedAttemptSchema = z.object({ view: answerFreeViewSchema, attempt: inProgressAttemptSchema });
export type StartedAttempt = z.infer<typeof startedAttemptSchema>;

export const submittedAttemptResponseSchema = z.object({ attempt: submittedAttemptSchema });
