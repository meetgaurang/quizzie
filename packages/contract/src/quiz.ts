import { z } from "zod";
import { descriptiveEvaluationSchema, resultVisibilitySchema, shortAnswerEvaluationSchema } from "./account.ts";
import { SHORT_TEXT_LIMIT } from "./answers.ts";
import { marksSchema } from "./attempt.ts";
import { madeBySchema } from "./extraction-jobs.ts";
import { quizLevelSchema } from "./level.ts";
import { answerBasisProblems, contentProblems } from "./question-rules.ts";
import {
  idSchema,
  MAX_QUESTIONS_HARD_LIMIT,
  type QuestionType,
  questionUnion,
  shapesWithImage,
  sourceRefSchema,
  storedImageSchema,
  TITLE_MAX_LENGTH,
} from "./question-shapes.ts";
import { durationMinutesSchema, sourceAssessmentSchema } from "./quiz-extraction.ts";

export const ANSWER_BASES = ["answer_key", "ai_solved", "manual_entry", "none"] as const;
export type AnswerBasis = (typeof ANSWER_BASES)[number];

export const TIME_LIMITS = ["none", "not_enforced", "enforced"] as const;
export const timeLimitSchema = z.enum(TIME_LIMITS);
export type TimeLimit = z.infer<typeof timeLimitSchema>;

export const QUIZ_STATUSES = ["draft", "published"] as const;

export const attemptInProgressNoticeSchema = z.object({
  profileId: z.uuid(),
  childName: z.string(),
  startedAt: z.iso.datetime({ offset: true }),
});
export type AttemptInProgressNotice = z.infer<typeof attemptInProgressNoticeSchema>;

export const FINISHED_NEXT = ["nothing", "reassigned", "taking_again"] as const;

export const finishedChildSchema = z.object({
  profileId: z.uuid(),
  attemptsSubmitted: z.number().int().positive(),
  lastSubmittedAt: z.iso.datetime({ offset: true }),
  marks: marksSchema,
  toMark: z.number().int().nonnegative(),
  next: z.enum(FINISHED_NEXT),
});
export type FinishedChild = z.infer<typeof finishedChildSchema>;

export const profileQuizSchema = z.object({
  quizId: z.uuid(),
  title: z.string().min(1),
  assigned: z.boolean(),
  takingSince: z.iso.datetime({ offset: true }).nullable(),
  finished: finishedChildSchema.nullable(),
});
export type ProfileQuiz = z.infer<typeof profileQuizSchema>;
export const profileQuizzesResponseSchema = z.object({ quizzes: z.array(profileQuizSchema) });
export type QuizStatus = (typeof QUIZ_STATUSES)[number];

export const pointsSchema = z
  .number()
  .positive()
  .max(100)
  .refine((points) => Math.abs(Math.round(points * 100) - points * 100) < 1e-9, "Use at most two decimal places");

const storedShapes = shapesWithImage(storedImageSchema);

export const storedContextSchema = storedShapes.context.extend({ sourceRefs: z.array(sourceRefSchema) });
export type StoredContext = z.infer<typeof storedContextSchema>;

const storedCommon = {
  id: idSchema,
  fromAiQuestionId: idSchema.nullable(),
  sourceNumber: z.string().min(1).nullable(),
  answerBasis: z.enum(ANSWER_BASES),
  prompt: z.string().min(1),
  contextId: idSchema.nullable(),
  sourceRefs: z.array(sourceRefSchema),
  explanation: z.string().min(1).nullable(),
  points: pointsSchema.nullable(),
  editedAfterDraft: z.boolean(),
};

export const storedQuestionSchema = questionUnion(storedCommon, storedImageSchema);
export type StoredQuestion = z.infer<typeof storedQuestionSchema>;
export type StoredQuestionOf<T extends QuestionType> = Extract<StoredQuestion, { type: T }>;

export function rubricTotal(rubric: { maxPoints: number }[]): number {
  return Math.round(rubric.reduce((sum, criterion) => sum + criterion.maxPoints, 0) * 100) / 100;
}

export function storedQuestionProblems(q: StoredQuestion): string[] {
  const at = `Question ${q.id}`;
  const problems: string[] = [];
  if (q.type === "descriptive") {
    const expected = q.rubric ? rubricTotal(q.rubric) : null;
    if (q.points !== expected) problems.push(`${at}: points must be the rubric total (${expected ?? "null"})`);
  } else if (q.points === null) {
    problems.push(`${at}: needs points`);
  }
  return problems;
}

export const quizContentShape = z.object({
  contexts: z.array(storedContextSchema),
  questions: z.array(storedQuestionSchema).min(1).max(MAX_QUESTIONS_HARD_LIMIT),
});

export const quizContentSchema = quizContentShape.superRefine((content, ctx) => {
  const problems = [
    ...contentProblems(content.contexts, content.questions),
    ...content.questions.flatMap((q) => [...answerBasisProblems(q), ...storedQuestionProblems(q)]),
  ];
  for (const message of problems) ctx.addIssue({ code: "custom", message });
});
export type QuizContent = z.infer<typeof quizContentShape>;

export function questionLabel(questions: { id: string; sourceNumber: string | null }[], questionId: string): string {
  const index = questions.findIndex((q) => q.id === questionId);
  const q = questions[index];
  const number = `Question ${index + 1}`;
  return q?.sourceNumber && q.sourceNumber !== String(index + 1)
    ? `${number} (${q.sourceNumber} in the source)`
    : number;
}

export function publishProblems(questions: StoredQuestion[]): string[] {
  return questions
    .filter((q) => q.answerBasis === "none")
    .map((q) => `${questionLabel(questions, q.id)} has no answer yet`);
}

export const quizOwnerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("app") }),
  z.object({ kind: z.literal("account"), accountId: z.uuid() }),
]);

export const quizSettingsSchema = z.object({
  resultVisibility: resultVisibilitySchema.nullable(),
  shortAnswerEvaluation: shortAnswerEvaluationSchema,
  descriptiveEvaluation: descriptiveEvaluationSchema,
  allowAnswerUpload: z.boolean().nullable(),
  showQuestionPoints: z.boolean().nullable(),
});
export type QuizSettings = z.infer<typeof quizSettingsSchema>;

export const parentQuizSchema = z.object({
  quizId: z.uuid(),
  quizVersion: z.number().int().positive(),
  status: z.enum(QUIZ_STATUSES),
  title: z.string().min(1),
  level: quizLevelSchema.nullable(),
  durationMinutes: durationMinutesSchema.nullable(),
  timeLimit: timeLimitSchema,
  owner: quizOwnerSchema,
  copiedFrom: z.object({ quizId: z.uuid(), quizVersion: z.number().int().positive() }).nullable(),
  settings: quizSettingsSchema,
  assignedProfileIds: z.array(z.uuid()),
  attemptsInProgress: z.array(attemptInProgressNoticeSchema),
  finished: z.array(finishedChildSchema),
  contexts: z.array(storedContextSchema),
  questions: z.array(storedQuestionSchema),
  sources: z.array(sourceAssessmentSchema),
  extractionNotes: z.array(z.string()),
  madeBy: madeBySchema.nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type ParentQuiz = z.infer<typeof parentQuizSchema>;
export const parentQuizResponseSchema = z.object({ quiz: parentQuizSchema });

export const quizSummarySchema = z.object({
  quizId: z.uuid(),
  quizVersion: z.number().int().positive(),
  status: z.enum(QUIZ_STATUSES),
  title: z.string().min(1),
  level: quizLevelSchema.nullable(),
  questionCount: z.number().int().nonnegative(),
  unansweredCount: z.number().int().nonnegative(),
  assignedProfileIds: z.array(z.uuid()),
  toMark: z.array(z.object({ profileId: z.uuid(), count: z.number().int().positive() })),
  madeBy: madeBySchema.nullable(),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type QuizSummary = z.infer<typeof quizSummarySchema>;
export const quizListResponseSchema = z.object({ quizzes: z.array(quizSummarySchema) });

export const quizDetailsInputSchema = z
  .object({
    title: z.string().trim().min(1).max(TITLE_MAX_LENGTH),
    level: quizLevelSchema.nullable(),
    durationMinutes: durationMinutesSchema.nullable(),
    timeLimit: timeLimitSchema,
  })
  .refine((details) => details.timeLimit === "none" || details.durationMinutes !== null, {
    message: "A time limit needs a duration",
    path: ["timeLimit"],
  });
export type QuizDetailsInput = z.infer<typeof quizDetailsInputSchema>;

export const questionPointsInputSchema = z.object({ points: pointsSchema });
export type QuestionPointsInput = z.infer<typeof questionPointsInputSchema>;

export const ACCEPTED_ANSWERS_LIMIT = 20;
export const RUBRIC_CRITERIA_LIMIT = 10;
export const MODEL_ANSWER_LIMIT = 30000;

function noRepeats(values: string[]): boolean {
  return new Set(values).size === values.length;
}

const acceptedAnswersInputSchema = z
  .array(z.string().trim().min(1, "An accepted answer can't be empty").max(SHORT_TEXT_LIMIT))
  .min(1, "Give at least one accepted answer")
  .max(ACCEPTED_ANSWERS_LIMIT)
  .refine(noRepeats, "An accepted answer is listed twice");

const rubricCriterionInputSchema = z.object({
  criterion: z.string().trim().min(1, "Every criterion needs a name").max(200),
  description: z.string().trim().min(1, "Every criterion needs a description").max(1000),
  maxPoints: pointsSchema,
});

export const questionAnswerInputSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("single_choice"), correctOptionId: idSchema }),
  z.object({
    type: z.literal("multi_select"),
    correctOptionIds: z.array(idSchema).min(1, "Pick at least one correct option").refine(noRepeats),
  }),
  z.object({ type: z.literal("true_false"), correctAnswer: z.boolean() }),
  z.object({ type: z.literal("short_answer"), acceptedAnswers: acceptedAnswersInputSchema }),
  z.object({
    type: z.literal("matching"),
    correctPairs: z.array(z.object({ leftId: idSchema, rightId: idSchema })).min(1),
  }),
  z.object({ type: z.literal("ordering"), correctOrder: z.array(idSchema).min(1) }),
  z.object({
    type: z.literal("fill_in_blanks"),
    blanks: z.array(z.object({ id: idSchema, acceptedAnswers: acceptedAnswersInputSchema })).min(1),
  }),
  z.object({
    type: z.literal("descriptive"),
    rubric: z
      .array(rubricCriterionInputSchema)
      .min(1, "Add at least one criterion")
      .max(RUBRIC_CRITERIA_LIMIT)
      .refine((rubric) => rubricTotal(rubric) <= 100, "The rubric can be worth at most 100 points"),
    modelAnswer: z.string().trim().min(1).max(MODEL_ANSWER_LIMIT).nullable(),
  }),
]);
export type QuestionAnswerInput = z.infer<typeof questionAnswerInputSchema>;
