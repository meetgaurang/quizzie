import { z } from "zod";
import { COUNTRY_CODES } from "./countries.ts";

export { COUNTRY_CODES };
export const MAX_CHILD_PROFILES = 10;
export const CHILD_AGES = { min: 1, max: 60 } as const;
export const NAME_MAX_LENGTH = 50;
export const CITY_MAX_LENGTH = 100;

export function birthYearRange(today: Date = new Date()): { earliest: number; latest: number } {
  const year = today.getUTCFullYear();
  return { earliest: year - CHILD_AGES.max, latest: year - CHILD_AGES.min };
}

export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const countryCodes: ReadonlySet<string> = new Set(COUNTRY_CODES);
export const countryCodeSchema = z.string().refine((code) => countryCodes.has(code), "Unknown country code");
export const timeZoneSchema = z.string().min(1).refine(isTimeZone, "Unknown time zone");
export const birthYearSchema = z
  .number()
  .int()
  .refine((year) => {
    const { earliest, latest } = birthYearRange();
    return year >= earliest && year <= latest;
  }, `Birth year must make the child between ${CHILD_AGES.min} and ${CHILD_AGES.max} years old`);

const requiredText = (max: number) => z.string().trim().min(1).max(max);

export const RESULT_VISIBILITIES = ["nothing", "score_only", "score_and_results", "score_results_and_answers"] as const;
export const resultVisibilitySchema = z.enum(RESULT_VISIBILITIES);
export type ResultVisibility = z.infer<typeof resultVisibilitySchema>;

export const SHORT_ANSWER_EVALUATIONS = [
  "accepted_answers_only",
  "accepted_answers_then_ai",
  "accepted_answers_then_parent",
] as const;
export const shortAnswerEvaluationSchema = z.enum(SHORT_ANSWER_EVALUATIONS);
export type ShortAnswerEvaluation = z.infer<typeof shortAnswerEvaluationSchema>;

export const DESCRIPTIVE_EVALUATIONS = ["ai_auto", "ai_suggest", "manual"] as const;
export const descriptiveEvaluationSchema = z.enum(DESCRIPTIVE_EVALUATIONS);
export type DescriptiveEvaluation = z.infer<typeof descriptiveEvaluationSchema>;

export const accountSettingsSchema = z.object({
  resultVisibility: resultVisibilitySchema,
  shortAnswerEvaluationDefault: shortAnswerEvaluationSchema,
  descriptiveEvaluationDefault: descriptiveEvaluationSchema,
  allowAnswerUpload: z.boolean(),
  showQuestionPoints: z.boolean(),
});
export type AccountSettings = z.infer<typeof accountSettingsSchema>;

export const AVATAR_COLORS = [
  "sky",
  "violet",
  "teal",
  "orange",
  "pink",
  "lime",
  "indigo",
  "yellow",
  "cyan",
  "fuchsia",
] as const;
export const avatarColorSchema = z.enum(AVATAR_COLORS);
export type AvatarColor = z.infer<typeof avatarColorSchema>;

export const childProfileSchema = z.object({
  profileId: z.uuid(),
  name: z.string().min(1),
  birthYear: z.number().int(),
  avatarColor: avatarColorSchema,
});
export type ChildProfile = z.infer<typeof childProfileSchema>;

const countSchema = z.number().int().min(0);
export const profileRemovalSchema = z.object({
  devices: countSchema,
  quizzes: countSchema,
  finishedAttempts: countSchema,
  attemptsInProgress: countSchema,
  answersToMark: countSchema,
});
export type ProfileRemoval = z.infer<typeof profileRemovalSchema>;

export const accountSchema = z.object({
  accountId: z.uuid(),
  email: z.email().nullable(),
  firstName: z.string().min(1).nullable(),
  lastName: z.string().min(1).nullable(),
  city: z.string().min(1).nullable(),
  country: z.string().length(2).nullable(),
  timeZone: z.string().min(1).nullable(),
  isAppOwner: z.boolean(),
  needsDetails: z.boolean(),
  settings: accountSettingsSchema,
  profiles: z.array(childProfileSchema),
});
export type Account = z.infer<typeof accountSchema>;

export const meResponseSchema = z.object({ account: accountSchema });
export type MeResponse = z.infer<typeof meResponseSchema>;

export const accountDetailsInputSchema = z.object({
  firstName: requiredText(NAME_MAX_LENGTH),
  lastName: requiredText(NAME_MAX_LENGTH).nullable(),
  city: requiredText(CITY_MAX_LENGTH).nullable(),
  country: countryCodeSchema,
  timeZone: timeZoneSchema,
});
export type AccountDetailsInput = z.infer<typeof accountDetailsInputSchema>;

export const childProfileInputSchema = z.object({
  name: requiredText(NAME_MAX_LENGTH),
  birthYear: birthYearSchema,
});
export type ChildProfileInput = z.infer<typeof childProfileInputSchema>;
