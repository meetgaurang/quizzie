import type { AiUsage } from "./provider.ts";

export const AI_CALL_ORIGINS = ["import", "comparison", "upload", "submission"] as const;
export type AiCallOrigin = (typeof AI_CALL_ORIGINS)[number];

export const AI_CALL_KINDS = ["extraction", "answer_filling", "grading"] as const;
export type AiCallKind = (typeof AI_CALL_KINDS)[number];

export const AI_CALL_STATUSES = ["succeeded", "invalid", "failed"] as const;
export type AiCallStatus = (typeof AI_CALL_STATUSES)[number];

export type AiCallLog = {
  runId: string;
  attempt: number;
  provider: string;
  model: string;
  promptVersion: string;
  status: AiCallStatus;
  problems: string[];
  error: string | null;
  response: unknown;
  replyText: string | null;
  usage: AiUsage;
  durationMs: number;
};
