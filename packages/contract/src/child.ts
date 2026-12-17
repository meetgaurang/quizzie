import { z } from "zod";
import { avatarColorSchema } from "./account.ts";
import { attemptStateSchema } from "./attempt.ts";

export const deviceLinkSchema = z.object({ token: z.string().min(1) });
export type DeviceLink = z.infer<typeof deviceLinkSchema>;

export const MAX_DEVICE_NAME_LENGTH = 60;
export const UNKNOWN_DEVICE_NAME = "Unknown device";

export const deviceNameSchema = z.string().trim().min(1).max(MAX_DEVICE_NAME_LENGTH);

export const childDeviceSchema = z.object({
  deviceId: z.uuid(),
  name: z.string(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime(),
});
export type ChildDevice = z.infer<typeof childDeviceSchema>;

export const childDevicesResponseSchema = z.object({ devices: z.array(childDeviceSchema) });

export const deviceLinkInputSchema = z.object({ token: z.string().min(1).max(200) });
export type DeviceLinkInput = z.infer<typeof deviceLinkInputSchema>;

export const deviceSetupInputSchema = deviceLinkInputSchema.extend({ deviceName: deviceNameSchema.optional() });
export type DeviceSetupInput = z.infer<typeof deviceSetupInputSchema>;

export const deviceRenameSchema = z.object({ name: deviceNameSchema });
export type DeviceRename = z.infer<typeof deviceRenameSchema>;

export const deviceLinkCheckSchema = z.object({ childName: z.string() });

export const deviceSignInSchema = z.object({ deviceToken: z.string().min(1), childName: z.string() });
export type DeviceSignIn = z.infer<typeof deviceSignInSchema>;

export const childQuizSummarySchema = z.object({
  quizId: z.uuid(),
  title: z.string(),
  questionCount: z.number().int().nonnegative(),
  durationMinutes: z.number().int().positive().nullable(),
  attempt: attemptStateSchema.nullable(),
});
export type ChildQuizSummary = z.infer<typeof childQuizSummarySchema>;

export const childHomeSchema = z.object({
  childName: z.string(),
  avatarColor: avatarColorSchema,
  quizzes: z.array(childQuizSummarySchema),
});
export type ChildHome = z.infer<typeof childHomeSchema>;
