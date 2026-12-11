import { z } from "zod";
import {
  type AiErrorKind,
  type AiFile,
  type AiProvider,
  AiProviderError,
  type AiReply,
  type AiRequest,
  type ModelCapabilities,
  type ModelInfo,
} from "./provider.ts";

export type OpenRouterSettings = {
  apiKey: string;
  baseUrl: string;
  dataCollection: "allow" | "deny";
  timeoutMs: number;
};

const MODEL_LIST_TTL_MS = 60 * 60 * 1000;

const modelListSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string().default(""),
      pricing: z.object({ prompt: z.string().optional(), completion: z.string().optional() }).loose().optional(),
      architecture: z
        .object({ input_modalities: z.array(z.string()).default([]) })
        .partial()
        .optional(),
      supported_parameters: z.array(z.string()).default([]),
      top_provider: z.object({ max_completion_tokens: z.number().nullable().optional() }).optional(),
    }),
  ),
});

const errorSchema = z.object({
  code: z.union([z.number(), z.string()]).optional(),
  message: z.string().optional(),
  metadata: z
    .object({ error_type: z.string().optional(), provider_name: z.string().optional(), raw: z.unknown().optional() })
    .loose()
    .optional(),
});

const completionSchema = z.object({
  error: errorSchema.optional(),
  choices: z
    .array(
      z.object({
        finish_reason: z.string().nullable().optional(),
        error: errorSchema.optional(),
        message: z
          .object({
            content: z.string().nullable().optional(),
            refusal: z.string().nullable().optional(),
          })
          .optional(),
      }),
    )
    .optional(),
  usage: z
    .object({
      prompt_tokens: z.number().optional(),
      completion_tokens: z.number().optional(),
      cost: z.number().optional(),
      prompt_tokens_details: z.object({ cached_tokens: z.number().optional() }).nullable().optional(),
    })
    .optional(),
});

const ERROR_TYPES: Record<string, AiErrorKind> = {
  rate_limit_exceeded: "rate_limited",
  provider_unavailable: "unavailable",
  provider_overloaded: "unavailable",
  server: "unavailable",
  timeout: "timed_out",
  context_length_exceeded: "too_large",
  max_tokens_exceeded: "too_large",
  payload_too_large: "too_large",
  image_too_large: "too_large",
  content_policy_violation: "refused",
  refusal: "refused",
  invalid_request: "bad_request",
  invalid_prompt: "bad_request",
  invalid_image: "bad_request",
};

function kindForStatus(status: number): AiErrorKind {
  if (status === 400 || status === 422) return "bad_request";
  if (status === 401 || status === 402 || status === 403) return "not_allowed";
  if (status === 404) return "unknown_model";
  if (status === 408 || status === 524) return "timed_out";
  if (status === 413) return "too_large";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "unavailable";
  return "unexpected";
}

function perMillion(pricePerToken: string | undefined): number | null {
  const price = Number(pricePerToken);
  return pricePerToken === undefined || !Number.isFinite(price) || price < 0 ? null : price * 1_000_000;
}

function retryAfterSeconds(header: string | null): number | null {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds);
  const date = Date.parse(header);
  return Number.isNaN(date) ? null : Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

function toError(error: z.infer<typeof errorSchema>, status: number, retryAfter: number | null): AiProviderError {
  const errorType = error.metadata?.error_type;
  const kind = (errorType && ERROR_TYPES[errorType]) || kindForStatus(Number(error.code) || status);
  return new AiProviderError(kind, `OpenRouter: ${errorDetail(error, status)}`, retryAfter);
}

const MAX_DETAIL_LENGTH = 1000;

function errorDetail(error: z.infer<typeof errorSchema>, status: number): string {
  const message = error.message ?? `HTTP ${status}`;
  const raw = error.metadata?.raw;
  if (raw === undefined || raw === null || raw === "") return message;
  const provider = error.metadata?.provider_name;
  const detail = (typeof raw === "string" ? raw : JSON.stringify(raw)).slice(0, MAX_DETAIL_LENGTH);
  return `${message} (${provider ? `${provider}: ` : ""}${detail})`;
}

function filePart(file: AiFile) {
  const dataUrl = `data:${file.mediaType};base64,${file.data.toString("base64")}`;
  return file.kind === "pdf"
    ? { type: "file", file: { filename: file.filename, file_data: dataUrl } }
    : { type: "image_url", image_url: { url: dataUrl } };
}

function requestBody(request: AiRequest, settings: OpenRouterSettings) {
  const [first, ...rest] = request.messages;
  if (first?.role !== "user") throw new Error("The first message must be from the user");
  return {
    model: request.model,
    max_tokens: request.maxOutputTokens,
    messages: [
      { role: "system", content: [{ type: "text", text: request.system, cache_control: { type: "ephemeral" } }] },
      { role: "user", content: [...request.files.map(filePart), { type: "text", text: first.text }] },
      ...rest.map((message) => ({ role: message.role, content: message.text })),
    ],
    ...(request.jsonSchema && {
      response_format: {
        type: "json_schema",
        json_schema: { name: request.jsonSchema.name, strict: true, schema: request.jsonSchema.schema },
      },
    }),
    provider: { require_parameters: request.jsonSchema !== null, data_collection: settings.dataCollection },
  };
}

export function createOpenRouterProvider(settings: OpenRouterSettings, fetchImpl: typeof fetch = fetch): AiProvider {
  const baseUrl = settings.baseUrl.replace(/\/+$/, "");
  const headers = {
    authorization: `Bearer ${settings.apiKey}`,
    "content-type": "application/json",
    "x-openrouter-title": "Quizzie",
  };
  let models: { loadedAt: number; byId: Map<string, ModelInfo> } | null = null;

  async function send(path: string, init: RequestInit): Promise<Response> {
    try {
      return await fetchImpl(`${baseUrl}${path}`, {
        ...init,
        headers,
        signal: AbortSignal.timeout(settings.timeoutMs),
      });
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === "TimeoutError") {
        throw new AiProviderError("timed_out", `OpenRouter: no reply within ${settings.timeoutMs / 1000} seconds`);
      }
      throw new AiProviderError("unavailable", `OpenRouter: ${(caught as Error).message}`);
    }
  }

  async function loadModels(): Promise<Map<string, ModelInfo>> {
    if (models && Date.now() - models.loadedAt < MODEL_LIST_TTL_MS) return models.byId;
    const response = await send("/models", { method: "GET" });
    if (!response.ok)
      throw new AiProviderError(kindForStatus(response.status), `OpenRouter: model list HTTP ${response.status}`);
    const list = modelListSchema.parse(await response.json());
    const byId = new Map(
      list.data.map((model) => {
        const inputs = model.architecture?.input_modalities ?? [];
        return [
          model.id,
          {
            id: model.id,
            name: model.name || model.id,
            inputUsdPerMillion: perMillion(model.pricing?.prompt),
            outputUsdPerMillion: perMillion(model.pricing?.completion),
            readsPdf: inputs.includes("file"),
            readsImages: inputs.includes("image"),
            enforcesJsonSchema: model.supported_parameters.includes("structured_outputs"),
            maxOutputTokens: model.top_provider?.max_completion_tokens ?? null,
          },
        ];
      }),
    );
    models = { loadedAt: Date.now(), byId };
    return byId;
  }

  return {
    name: "openrouter",

    async listModels() {
      return [...(await loadModels()).values()];
    },

    async capabilities(model): Promise<ModelCapabilities> {
      const found = (await loadModels()).get(model);
      if (!found) throw new AiProviderError("unknown_model", `OpenRouter has no model called ${model}`);
      return {
        readsPdf: found.readsPdf,
        readsImages: found.readsImages,
        enforcesJsonSchema: found.enforcesJsonSchema,
        maxOutputTokens: found.maxOutputTokens,
      };
    },

    async complete(request): Promise<AiReply> {
      const response = await send("/chat/completions", {
        method: "POST",
        body: JSON.stringify(requestBody(request, settings)),
      });
      const retryAfter = retryAfterSeconds(response.headers.get("retry-after"));
      const json: unknown = await response.json().catch(() => null);
      const parsed = completionSchema.safeParse(json);
      if (!response.ok) {
        throw toError(parsed.success && parsed.data.error ? parsed.data.error : {}, response.status, retryAfter);
      }
      if (!parsed.success)
        throw new AiProviderError("unexpected", "OpenRouter: the reply wasn't in the expected format");
      const body = parsed.data;
      if (body.error) throw toError(body.error, response.status, retryAfter);
      const choice = body.choices?.[0];
      if (!choice) throw new AiProviderError("unexpected", "OpenRouter: the reply had no choices");
      if (choice.error) throw toError(choice.error, response.status, retryAfter);
      if (choice.finish_reason === "error") throw new AiProviderError("unexpected", "OpenRouter: generation failed");

      const refused = choice.finish_reason === "content_filter" || Boolean(choice.message?.refusal);
      const usage = body.usage;
      return {
        text: choice.message?.content ?? "",
        ending: refused ? "refused" : choice.finish_reason === "length" ? "truncated" : "complete",
        usage: {
          inputTokens: usage?.prompt_tokens ?? null,
          cachedInputTokens: usage?.prompt_tokens_details?.cached_tokens ?? null,
          outputTokens: usage?.completion_tokens ?? null,
          costUsd: usage?.cost ?? null,
        },
      };
    },
  };
}
