export const AI_CALL_ORIGINS = ["import", "comparison", "upload"] as const;
export type AiCallOrigin = (typeof AI_CALL_ORIGINS)[number];

export const AI_CALL_KINDS = ["extraction", "answer_filling"] as const;
export type AiCallKind = (typeof AI_CALL_KINDS)[number];

export const AI_CALL_STATUSES = ["succeeded", "invalid", "failed"] as const;
export type AiCallStatus = (typeof AI_CALL_STATUSES)[number];
