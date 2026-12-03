import { z } from "zod";

const id = z.string().min(1);

const textPart = z.object({ id, text: z.string() });

function noRepeats(values: string[]): boolean {
  return new Set(values).size === values.length;
}

export const singleChoiceAnswerSchema = z.object({ type: z.literal("single_choice"), optionId: id });

export const multiSelectAnswerSchema = z.object({
  type: z.literal("multi_select"),
  optionIds: z.array(id).min(1).refine(noRepeats, "An option can be picked only once"),
});

export const trueFalseAnswerSchema = z.object({ type: z.literal("true_false"), value: z.boolean() });

export const shortAnswerAnswerSchema = z.object({ type: z.literal("short_answer"), text: z.string() });

export const matchingAnswerSchema = z.object({
  type: z.literal("matching"),
  pairs: z
    .array(z.object({ leftId: id, rightId: id }))
    .refine((pairs) => noRepeats(pairs.map((pair) => pair.leftId)), "A left item can be paired only once"),
});

export const orderingAnswerSchema = z.object({
  type: z.literal("ordering"),
  order: z.array(id).min(1).refine(noRepeats, "An item can appear only once"),
});

export const diagramLabellingAnswerSchema = z.object({
  type: z.literal("diagram_labelling"),
  labels: z.array(textPart).refine((parts) => noRepeats(parts.map((part) => part.id)), "A label can be answered once"),
});

export const fillInBlanksAnswerSchema = z.object({
  type: z.literal("fill_in_blanks"),
  blanks: z.array(textPart).refine((parts) => noRepeats(parts.map((part) => part.id)), "A blank can be answered once"),
});

export const descriptiveAnswerSchema = z.discriminatedUnion("kind", [
  z.object({ type: z.literal("descriptive"), kind: z.literal("text"), text: z.string() }),
  z.object({
    type: z.literal("descriptive"),
    kind: z.literal("upload"),
    uploadIds: z.array(id).min(1).refine(noRepeats, "An upload can be used only once"),
  }),
]);

export const answerSchema = z.discriminatedUnion("type", [
  singleChoiceAnswerSchema,
  multiSelectAnswerSchema,
  trueFalseAnswerSchema,
  shortAnswerAnswerSchema,
  matchingAnswerSchema,
  orderingAnswerSchema,
  diagramLabellingAnswerSchema,
  fillInBlanksAnswerSchema,
  descriptiveAnswerSchema,
]);

export type Answer = z.infer<typeof answerSchema>;
export type AnswerType = Answer["type"];
export type AnswerOf<T extends AnswerType> = Extract<Answer, { type: T }>;

export const SHORT_TEXT_LIMIT = 200;
export const DESCRIPTIVE_LIMITS = { short: 2000, long: 5000, essay: 30000 } as const;

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
}
