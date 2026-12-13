import { z } from "zod";

export const deviceLinkSchema = z.object({ token: z.string().min(1) });
export type DeviceLink = z.infer<typeof deviceLinkSchema>;

export const childDeviceSchema = z.object({
  deviceId: z.uuid(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime(),
});
export type ChildDevice = z.infer<typeof childDeviceSchema>;

export const childDevicesResponseSchema = z.object({ devices: z.array(childDeviceSchema) });

export const deviceLinkInputSchema = z.object({ token: z.string().min(1).max(200) });
export type DeviceLinkInput = z.infer<typeof deviceLinkInputSchema>;

export const deviceLinkCheckSchema = z.object({ childName: z.string() });

export const deviceSignInSchema = z.object({ deviceToken: z.string().min(1), childName: z.string() });
export type DeviceSignIn = z.infer<typeof deviceSignInSchema>;

export const childQuizSummarySchema = z.object({
  quizId: z.uuid(),
  title: z.string(),
  questionCount: z.number().int().nonnegative(),
  durationMinutes: z.number().int().positive().nullable(),
});
export type ChildQuizSummary = z.infer<typeof childQuizSummarySchema>;

export const childHomeSchema = z.object({
  childName: z.string(),
  quizzes: z.array(childQuizSummarySchema),
});
export type ChildHome = z.infer<typeof childHomeSchema>;
