import { z } from "zod";

export const QUIZ_LEVEL_AGES = { min: 3, max: 19 } as const;

export const quizLevelSchema = z
  .object({
    ages: z.object({
      min: z.number().int().min(QUIZ_LEVEL_AGES.min).max(QUIZ_LEVEL_AGES.max),
      max: z.number().int().min(QUIZ_LEVEL_AGES.min).max(QUIZ_LEVEL_AGES.max),
    }),
    label: z.string().min(1).nullable(),
    curriculum: z.string().min(1).nullable(),
  })
  .refine((level) => level.ages.min <= level.ages.max, {
    message: "ages.min must not be above ages.max",
    path: ["ages"],
  });

export type QuizLevel = z.infer<typeof quizLevelSchema>;
