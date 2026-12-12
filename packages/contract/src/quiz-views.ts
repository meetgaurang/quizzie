import { z } from "zod";
import { DESCRIPTIVE_LENGTHS, idSchema, type StoredImage, wordRangeSchema } from "./question-shapes.ts";
import type { StoredContext, StoredQuestion, TimeLimit } from "./quiz.ts";

export const viewImageSchema = z.object({ url: z.string().min(1), description: z.string().min(1) });
export type ViewImage = z.infer<typeof viewImageSchema>;

export const viewChoiceSchema = z.object({
  id: idSchema,
  text: z.string().nullable(),
  image: viewImageSchema.nullable(),
});
export type ViewChoice = z.infer<typeof viewChoiceSchema>;

const viewCommon = {
  id: idSchema,
  prompt: z.string(),
  contextId: idSchema.nullable(),
  image: viewImageSchema.nullable(),
  points: z.number().positive().nullable(),
};

export const viewQuestionSchema = z.discriminatedUnion("type", [
  z.object({ ...viewCommon, type: z.literal("single_choice"), options: z.array(viewChoiceSchema) }),
  z.object({ ...viewCommon, type: z.literal("multi_select"), options: z.array(viewChoiceSchema) }),
  z.object({ ...viewCommon, type: z.literal("true_false") }),
  z.object({ ...viewCommon, type: z.literal("short_answer") }),
  z.object({
    ...viewCommon,
    type: z.literal("matching"),
    leftItems: z.array(viewChoiceSchema),
    rightItems: z.array(viewChoiceSchema),
  }),
  z.object({ ...viewCommon, type: z.literal("ordering"), items: z.array(viewChoiceSchema) }),
  z.object({
    ...viewCommon,
    type: z.literal("diagram_labelling"),
    image: viewImageSchema,
    labels: z.array(z.object({ id: idSchema, marker: z.string() })),
    wordBank: z.array(z.string()).nullable(),
  }),
  z.object({
    ...viewCommon,
    type: z.literal("fill_in_blanks"),
    blanks: z.array(z.object({ id: idSchema })),
    wordBank: z.array(z.string()).nullable(),
  }),
  z.object({
    ...viewCommon,
    type: z.literal("descriptive"),
    length: z.enum(DESCRIPTIVE_LENGTHS),
    suggestedWordRange: wordRangeSchema.nullable(),
  }),
]);
export type ViewQuestion = z.infer<typeof viewQuestionSchema>;
export type ViewQuestionOf<T extends ViewQuestion["type"]> = Extract<ViewQuestion, { type: T }>;

export const viewContextSchema = z.object({
  id: idSchema,
  title: z.string().nullable(),
  text: z.string().nullable(),
  image: viewImageSchema.nullable(),
});
export type ViewContext = z.infer<typeof viewContextSchema>;

export const answerFreeViewSchema = z.object({
  quizId: z.uuid(),
  quizVersion: z.number().int().positive(),
  title: z.string(),
  showQuestionPoints: z.boolean(),
  timeLimit: z.object({ minutes: z.number().int().positive(), enforced: z.boolean() }).nullable(),
  contexts: z.array(viewContextSchema),
  questions: z.array(viewQuestionSchema),
});
export type AnswerFreeView = z.infer<typeof answerFreeViewSchema>;

export function displayOrder<T extends { id: string }>(items: T[], correctOrder: string[] | null): T[] {
  if (correctOrder === null) return items;
  const alreadyCorrect = items.every((item, index) => item.id === correctOrder[index]);
  return alreadyCorrect ? [...items].reverse() : items;
}

export type ImageUrl = (image: StoredImage) => string;

function viewImage(image: StoredImage | null, imageUrl: ImageUrl): ViewImage | null {
  return image ? { url: imageUrl(image), description: image.description } : null;
}

function viewChoices(choices: { id: string; text: string | null; image: StoredImage | null }[], imageUrl: ImageUrl) {
  return choices.map((choice) => ({ id: choice.id, text: choice.text, image: viewImage(choice.image, imageUrl) }));
}

export function toViewQuestion(q: StoredQuestion, imageUrl: ImageUrl): ViewQuestion {
  const common = {
    id: q.id,
    prompt: q.prompt,
    contextId: q.contextId,
    image: viewImage(q.image, imageUrl),
    points: q.points,
  };
  switch (q.type) {
    case "single_choice":
    case "multi_select":
      return { ...common, type: q.type, options: viewChoices(q.options, imageUrl) };
    case "true_false":
    case "short_answer":
      return { ...common, type: q.type };
    case "matching":
      return {
        ...common,
        type: q.type,
        leftItems: viewChoices(q.leftItems, imageUrl),
        rightItems: viewChoices(q.rightItems, imageUrl),
      };
    case "ordering":
      return { ...common, type: q.type, items: viewChoices(displayOrder(q.items, q.correctOrder), imageUrl) };
    case "diagram_labelling":
      return {
        ...common,
        type: q.type,
        image: { url: imageUrl(q.image), description: q.image.description },
        labels: q.labels.map((label) => ({ id: label.id, marker: label.marker })),
        wordBank: q.wordBank,
      };
    case "fill_in_blanks":
      return { ...common, type: q.type, blanks: q.blanks.map((blank) => ({ id: blank.id })), wordBank: q.wordBank };
    case "descriptive":
      return { ...common, type: q.type, length: q.length, suggestedWordRange: q.suggestedWordRange };
  }
}

export function toAnswerFreeView(
  quiz: {
    quizId: string;
    quizVersion: number;
    title: string;
    showQuestionPoints: boolean;
    durationMinutes: number | null;
    timeLimit: TimeLimit;
    contexts: StoredContext[];
    questions: StoredQuestion[];
  },
  imageUrl: ImageUrl,
): AnswerFreeView {
  return answerFreeViewSchema.parse({
    quizId: quiz.quizId,
    quizVersion: quiz.quizVersion,
    title: quiz.title,
    showQuestionPoints: quiz.showQuestionPoints,
    timeLimit:
      quiz.timeLimit === "none" || quiz.durationMinutes === null
        ? null
        : { minutes: quiz.durationMinutes, enforced: quiz.timeLimit === "enforced" },
    contexts: quiz.contexts.map((context) => ({
      id: context.id,
      title: context.title,
      text: context.text,
      image: viewImage(context.image, imageUrl),
    })),
    questions: quiz.questions.map((q) => toViewQuestion(q, imageUrl)),
  });
}
