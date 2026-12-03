import { z } from "zod";

export const QUESTION_TYPES = [
  "single_choice",
  "multi_select",
  "true_false",
  "short_answer",
  "matching",
  "ordering",
  "diagram_labelling",
  "fill_in_blanks",
  "descriptive",
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const DESCRIPTIVE_LENGTHS = ["short", "long", "essay"] as const;
export type DescriptiveLength = (typeof DESCRIPTIVE_LENGTHS)[number];

export const MAX_QUESTIONS_HARD_LIMIT = 100;
export const TITLE_MAX_LENGTH = 200;

export const idSchema = z.string().min(1).max(64);
const textSchema = z.string().min(1);

export const sourceRefSchema = z.object({ sourceId: idSchema, page: z.number().int().positive().nullable() });
export type SourceRef = z.infer<typeof sourceRefSchema>;

export const boxSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: z.number().gt(0).max(1),
  height: z.number().gt(0).max(1),
});

export const imageRefSchema = z.object({
  sourceId: idSchema,
  page: z.number().int().positive().nullable(),
  box: boxSchema,
  description: textSchema,
});
export type ImageRef = z.infer<typeof imageRefSchema>;

export const storedImageSchema = z.object({ imageId: z.uuid(), description: textSchema });
export type StoredImage = z.infer<typeof storedImageSchema>;

export const rubricCriterionSchema = z.object({
  criterion: textSchema,
  description: textSchema,
  maxPoints: z.number().positive(),
});
export type RubricCriterion = z.infer<typeof rubricCriterionSchema>;

export const wordRangeSchema = z
  .object({ min: z.number().int().positive(), max: z.number().int().positive() })
  .refine((range) => range.min <= range.max, "min must not be above max");

export function shapesWithImage<I extends z.ZodType>(image: I) {
  const choice = z.object({ id: idSchema, text: textSchema.nullable(), image: image.nullable() });
  const choices = (min: number, max: number) => z.array(choice).min(min).max(max);
  const accepted = z.array(textSchema).min(1);
  const wordBank = z.array(textSchema).min(1).nullable();
  return {
    choice,
    context: z.object({
      id: idSchema,
      title: textSchema.nullable(),
      text: textSchema.nullable(),
      image: image.nullable(),
    }),
    fields: {
      single_choice: { options: choices(2, 8), correctOptionId: idSchema.nullable() },
      multi_select: { options: choices(2, 8), correctOptionIds: z.array(idSchema).min(1).nullable() },
      true_false: { correctAnswer: z.boolean().nullable() },
      short_answer: { acceptedAnswers: accepted.nullable() },
      matching: {
        leftItems: choices(2, 10),
        rightItems: choices(2, 12),
        correctPairs: z.array(z.object({ leftId: idSchema, rightId: idSchema })).nullable(),
      },
      ordering: { items: choices(3, 10), correctOrder: z.array(idSchema).nullable() },
      diagram_labelling: {
        image,
        labels: z
          .array(z.object({ id: idSchema, marker: textSchema, acceptedAnswers: accepted.nullable() }))
          .min(1)
          .max(15),
        wordBank,
      },
      fill_in_blanks: {
        blanks: z
          .array(z.object({ id: idSchema, acceptedAnswers: accepted.nullable() }))
          .min(1)
          .max(10),
        wordBank,
      },
      descriptive: {
        length: z.enum(DESCRIPTIVE_LENGTHS),
        rubric: z.array(rubricCriterionSchema).min(1).nullable(),
        modelAnswer: textSchema.nullable(),
        suggestedWordRange: wordRangeSchema.nullable(),
      },
    },
  };
}

export function questionUnion<Common extends z.ZodRawShape, I extends z.ZodType>(common: Common, image: I) {
  const { fields } = shapesWithImage(image);
  const commonWithImage = { ...common, image: image.nullable() };
  return z.discriminatedUnion("type", [
    z.object({ ...commonWithImage, type: z.literal("single_choice"), ...fields.single_choice }),
    z.object({ ...commonWithImage, type: z.literal("multi_select"), ...fields.multi_select }),
    z.object({ ...commonWithImage, type: z.literal("true_false"), ...fields.true_false }),
    z.object({ ...commonWithImage, type: z.literal("short_answer"), ...fields.short_answer }),
    z.object({ ...commonWithImage, type: z.literal("matching"), ...fields.matching }),
    z.object({ ...commonWithImage, type: z.literal("ordering"), ...fields.ordering }),
    z.object({ ...commonWithImage, type: z.literal("diagram_labelling"), ...fields.diagram_labelling }),
    z.object({ ...commonWithImage, type: z.literal("fill_in_blanks"), ...fields.fill_in_blanks }),
    z.object({ ...commonWithImage, type: z.literal("descriptive"), ...fields.descriptive }),
  ]);
}
