export type AiFile = {
  kind: "pdf" | "image";
  filename: string;
  mediaType: string;
  data: Buffer;
};

export type AiMessage = { role: "user" | "assistant"; text: string };

export type AiRequest = {
  model: string;
  system: string;
  files: AiFile[];
  messages: AiMessage[];
  jsonSchema: { name: string; schema: Record<string, unknown> } | null;
  maxOutputTokens: number;
};

export type AiUsage = {
  inputTokens: number | null;
  cachedInputTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
};

export type AiReply = {
  text: string;
  ending: "complete" | "truncated" | "refused";
  usage: AiUsage;
};

export type ModelCapabilities = {
  readsPdf: boolean;
  readsImages: boolean;
  enforcesJsonSchema: boolean;
  maxOutputTokens: number | null;
};

export type ModelInfo = ModelCapabilities & {
  id: string;
  name: string;
  inputUsdPerMillion: number | null;
  outputUsdPerMillion: number | null;
};

export const AI_ERROR_KINDS = [
  "rate_limited",
  "unavailable",
  "timed_out",
  "refused",
  "too_large",
  "unknown_model",
  "not_allowed",
  "bad_request",
  "unexpected",
] as const;
export type AiErrorKind = (typeof AI_ERROR_KINDS)[number];

const RETRYABLE: ReadonlySet<AiErrorKind> = new Set(["rate_limited", "unavailable", "timed_out"]);

export class AiProviderError extends Error {
  readonly kind: AiErrorKind;
  readonly retryAfterSeconds: number | null;

  constructor(kind: AiErrorKind, message: string, retryAfterSeconds: number | null = null) {
    super(message);
    this.name = "AiProviderError";
    this.kind = kind;
    this.retryAfterSeconds = retryAfterSeconds;
  }

  get retryable(): boolean {
    return RETRYABLE.has(this.kind);
  }
}

export type AiProvider = {
  name: string;
  listModels(): Promise<ModelInfo[]>;
  capabilities(model: string): Promise<ModelCapabilities>;
  complete(request: AiRequest): Promise<AiReply>;
};
