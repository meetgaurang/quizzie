import { z } from "zod";

export const RESULT_VISIBILITIES = ["score_only", "score_and_results", "score_results_and_answers"] as const;
export const resultVisibilitySchema = z.enum(RESULT_VISIBILITIES);
export type ResultVisibility = z.infer<typeof resultVisibilitySchema>;

export const DESCRIPTIVE_EVALUATIONS = ["ai_auto", "ai_suggest", "manual"] as const;
export const descriptiveEvaluationSchema = z.enum(DESCRIPTIVE_EVALUATIONS);
export type DescriptiveEvaluation = z.infer<typeof descriptiveEvaluationSchema>;

export const accountSettingsSchema = z.object({
  resultVisibility: resultVisibilitySchema,
  descriptiveEvaluationDefault: descriptiveEvaluationSchema,
  allowAnswerUpload: z.boolean(),
});
export type AccountSettings = z.infer<typeof accountSettingsSchema>;

export const childProfileSchema = z.object({
  profileId: z.uuid(),
  name: z.string().min(1),
  yearLevel: z.string().min(1).nullable(),
});
export type ChildProfile = z.infer<typeof childProfileSchema>;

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
