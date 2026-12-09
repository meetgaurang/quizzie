import { z } from "zod";
import { quizLevelSchema } from "./level.ts";
import { answerBasisProblems, contentProblems } from "./question-rules.ts";
import {
  type ImageRef,
  idSchema,
  imageRefSchema,
  MAX_QUESTIONS_HARD_LIMIT,
  questionUnion,
  shapesWithImage,
  sourceRefSchema,
} from "./question-shapes.ts";

export const CONTRACT_VERSION = "1";

export const extractionSourceSchema = z.object({
  sourceId: idSchema,
  kind: z.enum(["pdf", "image"]),
  filename: z.string().min(1),
  pageCount: z.number().int().positive().nullable(),
});
export type ExtractionSource = z.infer<typeof extractionSourceSchema>;

export const extractionRequestSchema = z.object({
  contractVersion: z.literal(CONTRACT_VERSION),
  sources: z.array(extractionSourceSchema).min(1),
  options: z.object({ maxQuestions: z.number().int().positive().max(MAX_QUESTIONS_HARD_LIMIT) }),
});
export type ExtractionRequest = z.infer<typeof extractionRequestSchema>;

export const sourceAssessmentSchema = z.object({
  sourceId: idSchema,
  contentKind: z.enum(["questions", "no_questions", "unusable"]),
  hasAnswerKey: z.boolean(),
  handwriting: z.enum(["none", "partial", "mostly"]),
  notes: z.string().min(1).nullable(),
});
export type SourceAssessment = z.infer<typeof sourceAssessmentSchema>;

export const DURATION_MAX_MINUTES = 300;
export const durationMinutesSchema = z.number().int().min(1).max(DURATION_MAX_MINUTES);

export const extractedDurationSchema = z.object({
  minutes: durationMinutesSchema,
  basis: z.enum(["source", "estimated"]),
});
export type ExtractedDuration = z.infer<typeof extractedDurationSchema>;

const extractionShapes = shapesWithImage(imageRefSchema);

export const extractedContextSchema = extractionShapes.context.extend({
  sourceRefs: z.array(sourceRefSchema).min(1),
});
export type ExtractedContext = z.infer<typeof extractedContextSchema>;

export const extractedQuestionSchema = questionUnion(
  {
    id: idSchema,
    sourceNumber: z.string().min(1).nullable(),
    answerBasis: z.enum(["answer_key", "none"]),
    prompt: z.string().min(1),
    contextId: idSchema.nullable(),
    sourceRefs: z.array(sourceRefSchema).min(1),
    explanation: z.string().min(1).nullable(),
  },
  imageRefSchema,
);
export type ExtractedQuestion = z.infer<typeof extractedQuestionSchema>;

export const extractionResponseShape = z.object({
  contractVersion: z.literal(CONTRACT_VERSION),
  status: z.enum(["ok", "insufficient_content"]),
  reason: z.string().min(1).nullable(),
  title: z.string().min(1),
  level: quizLevelSchema.nullable(),
  duration: extractedDurationSchema.nullable(),
  sourceAssessments: z.array(sourceAssessmentSchema).min(1),
  contexts: z.array(extractedContextSchema),
  questions: z.array(extractedQuestionSchema).max(MAX_QUESTIONS_HARD_LIMIT),
});
export type ExtractionResponse = z.infer<typeof extractionResponseShape>;

export type ExtractionCheck = { sources: { sourceId: string; pageCount: number | null }[]; maxQuestions: number };

export function imagesIn(item: ExtractedQuestion | ExtractedContext): { where: string; image: ImageRef }[] {
  const found: { where: string; image: ImageRef }[] = [];
  if (item.image) found.push({ where: "image", image: item.image });
  const choiceLists = "type" in item ? choiceListsOf(item) : [];
  for (const [kind, choices] of choiceLists) {
    for (const choice of choices) if (choice.image) found.push({ where: `${kind} ${choice.id}`, image: choice.image });
  }
  return found;
}

function choiceListsOf(q: ExtractedQuestion): [string, { id: string; image: ImageRef | null }[]][] {
  switch (q.type) {
    case "single_choice":
    case "multi_select":
      return [["option", q.options]];
    case "matching":
      return [
        ["left item", q.leftItems],
        ["right item", q.rightItems],
      ];
    case "ordering":
      return [["item", q.items]];
    default:
      return [];
  }
}

export function extractionProblems(response: ExtractionResponse, check: ExtractionCheck): string[] {
  const problems: string[] = [];
  if (response.status === "ok" && response.questions.length === 0)
    problems.push("An ok result needs at least one question");
  if (response.status === "ok" && response.duration === null) problems.push("An ok result needs a duration");
  if (response.status === "insufficient_content") {
    if (response.questions.length > 0) problems.push("An insufficient_content result must have no questions");
    if (response.reason === null) problems.push("An insufficient_content result needs a reason");
  }
  if (response.questions.length > check.maxQuestions) {
    problems.push(`There are ${response.questions.length} questions; the limit is ${check.maxQuestions}`);
  }

  const pageCounts = new Map(check.sources.map((source) => [source.sourceId, source.pageCount]));
  const assessed = response.sourceAssessments.map((assessment) => assessment.sourceId);
  const expected = [...pageCounts.keys()];
  if (assessed.length !== expected.length || expected.some((sourceId) => !assessed.includes(sourceId))) {
    problems.push(`sourceAssessments must have exactly one entry per source (${expected.join(", ")})`);
  }

  const checkRef = (where: string, ref: { sourceId: string; page: number | null }) => {
    if (!pageCounts.has(ref.sourceId)) {
      problems.push(`${where} refers to unknown source ${ref.sourceId}`);
      return;
    }
    const pageCount = pageCounts.get(ref.sourceId);
    if (ref.page !== null && pageCount != null && ref.page > pageCount) {
      problems.push(`${where} refers to page ${ref.page} of ${ref.sourceId}, which has ${pageCount} pages`);
    }
  };
  for (const item of [...response.contexts, ...response.questions]) {
    const at = "type" in item ? `Question ${item.id}` : `Context ${item.id}`;
    for (const ref of item.sourceRefs) checkRef(`${at} sourceRefs`, ref);
    for (const { where, image } of imagesIn(item)) {
      checkRef(`${at} ${where}`, image);
      if (image.box.x + image.box.width > 1 || image.box.y + image.box.height > 1) {
        problems.push(`${at} ${where}: box must lie within the page`);
      }
    }
  }

  problems.push(...contentProblems(response.contexts, response.questions));
  for (const q of response.questions) problems.push(...answerBasisProblems(q));
  return problems;
}

export function extractionResponseSchema(check: ExtractionCheck) {
  return extractionResponseShape.superRefine((response, ctx) => {
    for (const message of extractionProblems(response, check)) ctx.addIssue({ code: "custom", message });
  });
}

export function sourcesFromAssessments(response: { sourceAssessments: { sourceId: string }[] }) {
  return response.sourceAssessments.map((assessment) => ({ sourceId: assessment.sourceId, pageCount: null }));
}
