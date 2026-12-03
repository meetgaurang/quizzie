import { z } from "zod";
import { descriptiveEvaluationSchema, resultVisibilitySchema } from "./account.ts";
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
import { sourceAssessmentSchema } from "./quiz-extraction.ts";

export const EVALUATIONS = [
  "automatic",
  "accepted_answers_then_ai",
  "accepted_answers_only",
  "ai_auto",
  "ai_suggest",
  "manual",
] as const;
export const evaluationSchema = z.enum(EVALUATIONS);
export type Evaluation = z.infer<typeof evaluationSchema>;

export const EVALUATIONS_BY_TYPE: Record<QuestionType, readonly Evaluation[]> = {
  single_choice: ["automatic"],
  multi_select: ["automatic"],
  true_false: ["automatic"],
  matching: ["automatic"],
  ordering: ["automatic"],
  short_answer: ["accepted_answers_then_ai", "accepted_answers_only"],
  diagram_labelling: ["accepted_answers_then_ai", "accepted_answers_only"],
  fill_in_blanks: ["accepted_answers_then_ai", "accepted_answers_only"],
  descriptive: ["ai_auto", "ai_suggest", "manual"],
};

export const ANSWER_BASES = ["answer_key", "ai_solved", "manual_entry", "none"] as const;
export type AnswerBasis = (typeof ANSWER_BASES)[number];

export const QUIZ_STATUSES = ["draft", "published"] as const;
export type QuizStatus = (typeof QUIZ_STATUSES)[number];

export const pointsSchema = z
  .number()
  .positive()
  .max(100)
  .refine((points) => Math.abs(Math.round(points * 100) - points * 100) < 1e-9, "Use at most two decimal places");

const storedShapes = shapesWithImage(storedImageSchema);

export const storedContextSchema = storedShapes.context.extend({ sourceRefs: z.array(sourceRefSchema) });
export type StoredContext = z.infer<typeof storedContextSchema>;

export const storedQuestionSchema = questionUnion(
  {
    id: idSchema,
    fromAiQuestionId: idSchema.nullable(),
    sourceNumber: z.string().min(1).nullable(),
    answerBasis: z.enum(ANSWER_BASES),
    prompt: z.string().min(1),
    contextId: idSchema.nullable(),
    sourceRefs: z.array(sourceRefSchema),
    explanation: z.string().min(1).nullable(),
    evaluation: evaluationSchema,
    points: pointsSchema.nullable(),
    editedAfterDraft: z.boolean(),
  },
  storedImageSchema,
);
export type StoredQuestion = z.infer<typeof storedQuestionSchema>;
export type StoredQuestionOf<T extends QuestionType> = Extract<StoredQuestion, { type: T }>;

export function rubricTotal(rubric: { maxPoints: number }[]): number {
  return Math.round(rubric.reduce((sum, criterion) => sum + criterion.maxPoints, 0) * 100) / 100;
}

export function storedQuestionProblems(q: StoredQuestion): string[] {
  const at = `Question ${q.id}`;
  const problems: string[] = [];
  if (!EVALUATIONS_BY_TYPE[q.type].includes(q.evaluation)) {
    problems.push(`${at}: evaluation ${q.evaluation} isn't allowed for ${q.type}`);
  }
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
  descriptiveEvaluationDefault: descriptiveEvaluationSchema.nullable(),
  allowAnswerUpload: z.boolean().nullable(),
});
export type QuizSettings = z.infer<typeof quizSettingsSchema>;

export const parentQuizSchema = z.object({
  quizId: z.uuid(),
  quizVersion: z.number().int().positive(),
  status: z.enum(QUIZ_STATUSES),
  title: z.string().min(1),
  level: quizLevelSchema.nullable(),
  owner: quizOwnerSchema,
  copiedFrom: z.object({ quizId: z.uuid(), quizVersion: z.number().int().positive() }).nullable(),
  settings: quizSettingsSchema,
  assignedProfileIds: z.array(z.uuid()),
  contexts: z.array(storedContextSchema),
  questions: z.array(storedQuestionSchema),
  sources: z.array(sourceAssessmentSchema),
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
  updatedAt: z.iso.datetime({ offset: true }),
});
export type QuizSummary = z.infer<typeof quizSummarySchema>;
export const quizListResponseSchema = z.object({ quizzes: z.array(quizSummarySchema) });

export const quizDetailsInputSchema = z.object({
  title: z.string().trim().min(1).max(TITLE_MAX_LENGTH),
  level: quizLevelSchema.nullable(),
});
export type QuizDetailsInput = z.infer<typeof quizDetailsInputSchema>;

export const questionGradingInputSchema = z.object({
  evaluation: evaluationSchema,
  points: pointsSchema.nullable(),
});
export type QuestionGradingInput = z.infer<typeof questionGradingInputSchema>;

export const quizAssignmentsInputSchema = z.object({
  profileIds: z.array(z.uuid()).refine((ids) => new Set(ids).size === ids.length, "A child can be listed only once"),
});
export type QuizAssignmentsInput = z.infer<typeof quizAssignmentsInputSchema>;
