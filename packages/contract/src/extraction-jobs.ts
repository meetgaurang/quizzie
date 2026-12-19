import { z } from "zod";

const MB = 1024 * 1024;

export const UPLOAD_LIMITS = {
  files: 10,
  pdfBytes: 50 * MB,
  imageBytes: 20 * MB,
  totalBytes: 100 * MB,
  pages: 100,
} as const;

export const UPLOAD_FILE_TYPES = {
  "application/pdf": "pdf",
  "image/png": "image",
  "image/jpeg": "image",
  "image/webp": "image",
  "image/gif": "image",
} as const satisfies Record<string, "pdf" | "image">;
export type UploadMediaType = keyof typeof UPLOAD_FILE_TYPES;

export function uploadKind(mediaType: string): "pdf" | "image" | null {
  return Object.hasOwn(UPLOAD_FILE_TYPES, mediaType) ? UPLOAD_FILE_TYPES[mediaType as UploadMediaType] : null;
}

export const EXTRACTION_JOB_STATUSES = ["queued", "running", "succeeded", "failed"] as const;
export type ExtractionJobStatus = (typeof EXTRACTION_JOB_STATUSES)[number];

export const uploadedFileSchema = z.object({
  filename: z.string().min(1),
  kind: z.enum(["pdf", "image"]),
  sizeBytes: z.number().int().nonnegative(),
  pages: z.number().int().positive(),
});
export type UploadedFile = z.infer<typeof uploadedFileSchema>;

export const extractionJobSchema = z.object({
  jobId: z.uuid(),
  status: z.enum(EXTRACTION_JOB_STATUSES),
  model: z.string().min(1),
  files: z.array(uploadedFileSchema),
  quizId: z.uuid().nullable(),
  reason: z.string().nullable(),
  problems: z.array(z.string()),
  createdAt: z.iso.datetime({ offset: true }),
  finishedAt: z.iso.datetime({ offset: true }).nullable(),
});
export type ExtractionJob = z.infer<typeof extractionJobSchema>;
export const extractionJobResponseSchema = z.object({ job: extractionJobSchema });

export const quizMakingSchema = z.object({
  available: z.boolean(),
  defaultModel: z.string().nullable(),
  canChooseModel: z.boolean(),
});
export type QuizMaking = z.infer<typeof quizMakingSchema>;

export const aiModelSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  readsPdf: z.boolean(),
  readsImages: z.boolean(),
  enforcesJsonSchema: z.boolean(),
  inputUsdPerMillion: z.number().nullable(),
  outputUsdPerMillion: z.number().nullable(),
});
export type AiModel = z.infer<typeof aiModelSchema>;
export const aiModelsResponseSchema = z.object({ models: z.array(aiModelSchema) });

export const appSettingsSchema = z.object({
  extractionModel: z.string().trim().min(1).max(200).nullable(),
  gradingModel: z.string().trim().min(1).max(200).nullable(),
});
export type AppSettings = z.infer<typeof appSettingsSchema>;
export const appSettingsResponseSchema = z.object({ settings: appSettingsSchema });

export const madeBySchema = z.object({
  provider: z.string(),
  model: z.string(),
  promptVersion: z.string(),
});
export type MadeBy = z.infer<typeof madeBySchema>;
