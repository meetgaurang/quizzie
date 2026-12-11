import { describe, expect, it } from "vitest";
import { createOpenRouterProvider, type OpenRouterSettings } from "./openrouter.ts";
import { AiProviderError, type AiRequest } from "./provider.ts";

const settings: OpenRouterSettings = {
  apiKey: "test-key",
  baseUrl: "https://router.test/api/v1/",
  dataCollection: "deny",
  timeoutMs: 1000,
};

const request: AiRequest = {
  model: "vendor/model",
  system: "Extract the quiz.",
  files: [
    { kind: "pdf", filename: "quiz.pdf", mediaType: "application/pdf", data: Buffer.from("pdf") },
    { kind: "image", filename: "page.png", mediaType: "image/png", data: Buffer.from("png") },
  ],
  messages: [
    { role: "user", text: "Sources: s1, s2" },
    { role: "assistant", text: "{}" },
    { role: "user", text: "Fix it" },
  ],
  jsonSchema: { name: "quiz_extraction", schema: { type: "object" } },
  maxOutputTokens: 16000,
};

type Sent = { url: string; init: RequestInit };

function fakeFetch(status: number, body: unknown, headers: Record<string, string> = {}) {
  const sent: Sent[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    sent.push({ url, init });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });
  }) as typeof fetch;
  return { fetchImpl, sent };
}

const okBody = {
  choices: [{ finish_reason: "stop", message: { content: '{"ok":true}' } }],
  usage: { prompt_tokens: 1200, completion_tokens: 300, cost: 0.0042, prompt_tokens_details: { cached_tokens: 900 } },
};

async function failure(promise: Promise<unknown>): Promise<AiProviderError> {
  const caught = await promise.then(
    () => null,
    (error: unknown) => error,
  );
  if (!(caught instanceof AiProviderError)) throw new Error(`Expected an AiProviderError, got ${String(caught)}`);
  return caught;
}

describe("OpenRouter provider", () => {
  it("sends files, the schema and privacy settings in the request", async () => {
    const { fetchImpl, sent } = fakeFetch(200, okBody);
    await createOpenRouterProvider(settings, fetchImpl).complete(request);

    const [call] = sent;
    expect(call?.url).toBe("https://router.test/api/v1/chat/completions");
    expect(call?.init.headers).toMatchObject({ authorization: "Bearer test-key" });
    const body = JSON.parse(String(call?.init.body));
    expect(body.model).toBe("vendor/model");
    expect(body.max_tokens).toBe(16000);
    expect(body.messages[0]).toEqual({
      role: "system",
      content: [{ type: "text", text: "Extract the quiz.", cache_control: { type: "ephemeral" } }],
    });
    expect(body.messages[1].content).toEqual([
      {
        type: "file",
        file: {
          filename: "quiz.pdf",
          file_data: `data:application/pdf;base64,${Buffer.from("pdf").toString("base64")}`,
        },
      },
      { type: "image_url", image_url: { url: `data:image/png;base64,${Buffer.from("png").toString("base64")}` } },
      { type: "text", text: "Sources: s1, s2" },
    ]);
    expect(body.messages.slice(2)).toEqual([
      { role: "assistant", content: "{}" },
      { role: "user", content: "Fix it" },
    ]);
    expect(body.response_format).toEqual({
      type: "json_schema",
      json_schema: { name: "quiz_extraction", strict: true, schema: { type: "object" } },
    });
    expect(body.provider).toEqual({ require_parameters: true, data_collection: "deny" });
  });

  it("leaves out the schema when the request has none", async () => {
    const { fetchImpl, sent } = fakeFetch(200, okBody);
    await createOpenRouterProvider(settings, fetchImpl).complete({ ...request, jsonSchema: null });
    const body = JSON.parse(String(sent[0]?.init.body));
    expect(body.response_format).toBeUndefined();
    expect(body.provider.require_parameters).toBe(false);
  });

  it("returns the text and usage", async () => {
    const { fetchImpl } = fakeFetch(200, okBody);
    expect(await createOpenRouterProvider(settings, fetchImpl).complete(request)).toEqual({
      text: '{"ok":true}',
      ending: "complete",
      usage: { inputTokens: 1200, cachedInputTokens: 900, outputTokens: 300, costUsd: 0.0042 },
    });
  });

  it("reports replies cut off at the output limit and refusals", async () => {
    const cut = fakeFetch(200, { choices: [{ finish_reason: "length", message: { content: '{"a' } }] });
    expect((await createOpenRouterProvider(settings, cut.fetchImpl).complete(request)).ending).toBe("truncated");
    const refused = fakeFetch(200, { choices: [{ finish_reason: "stop", message: { content: null, refusal: "No" } }] });
    expect((await createOpenRouterProvider(settings, refused.fetchImpl).complete(request)).ending).toBe("refused");
  });

  it("maps HTTP errors to our kinds, with the wait time", async () => {
    const busy = fakeFetch(429, { error: { code: 429, message: "Slow down" } }, { "retry-after": "12" });
    const error = await failure(createOpenRouterProvider(settings, busy.fetchImpl).complete(request));
    expect(error).toMatchObject({ kind: "rate_limited", retryAfterSeconds: 12, retryable: true });
    expect(error.message).toBe("OpenRouter: Slow down");

    const credit = fakeFetch(402, { error: { code: 402, message: "Insufficient credits" } });
    expect(await failure(createOpenRouterProvider(settings, credit.fetchImpl).complete(request))).toMatchObject({
      kind: "not_allowed",
      retryable: false,
    });

    const provider = fakeFetch(400, {
      error: {
        code: 400,
        message: "Provider returned error",
        metadata: { provider_name: "Anthropic", raw: '{"message":"Schema too complex"}' },
      },
    });
    expect((await failure(createOpenRouterProvider(settings, provider.fetchImpl).complete(request))).message).toBe(
      'OpenRouter: Provider returned error (Anthropic: {"message":"Schema too complex"})',
    );

    const gateway = fakeFetch(502, "<html>Bad gateway</html>");
    expect((await failure(createOpenRouterProvider(settings, gateway.fetchImpl).complete(request))).kind).toBe(
      "unavailable",
    );
  });

  it("treats errors inside a 200 reply as errors", async () => {
    const whole = fakeFetch(200, {
      error: { code: 502, message: "Provider failed", metadata: { error_type: "provider_overloaded" } },
    });
    expect((await failure(createOpenRouterProvider(settings, whole.fetchImpl).complete(request))).kind).toBe(
      "unavailable",
    );

    const partial = fakeFetch(200, {
      choices: [
        {
          finish_reason: "error",
          message: { content: '{"par' },
          error: { code: 400, message: "Flagged", metadata: { error_type: "content_policy_violation" } },
        },
      ],
    });
    expect((await failure(createOpenRouterProvider(settings, partial.fetchImpl).complete(request))).kind).toBe(
      "refused",
    );
  });

  it("reports a timeout when no reply arrives in time", async () => {
    const hanging = (async (_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      })) as typeof fetch;
    const error = await failure(createOpenRouterProvider({ ...settings, timeoutMs: 10 }, hanging).complete(request));
    expect(error.kind).toBe("timed_out");
  });

  it("reads model capabilities from the model list, once", async () => {
    const { fetchImpl, sent } = fakeFetch(200, {
      data: [
        {
          id: "vendor/model",
          name: "Vendor: Model",
          pricing: { prompt: "0.000002", completion: "0.00001" },
          architecture: { input_modalities: ["text", "image", "file"] },
          supported_parameters: ["max_tokens", "response_format", "structured_outputs"],
          top_provider: { max_completion_tokens: 64000 },
        },
        { id: "vendor/text-only", architecture: { input_modalities: ["text"] }, supported_parameters: [] },
      ],
    });
    const provider = createOpenRouterProvider(settings, fetchImpl);
    expect(await provider.capabilities("vendor/model")).toEqual({
      readsPdf: true,
      readsImages: true,
      enforcesJsonSchema: true,
      maxOutputTokens: 64000,
    });
    expect(await provider.capabilities("vendor/text-only")).toEqual({
      readsPdf: false,
      readsImages: false,
      enforcesJsonSchema: false,
      maxOutputTokens: null,
    });
    expect((await failure(provider.capabilities("vendor/missing"))).kind).toBe("unknown_model");
    expect((await provider.listModels()).map((model) => [model.id, model.name, model.inputUsdPerMillion])).toEqual([
      ["vendor/model", "Vendor: Model", 2],
      ["vendor/text-only", "vendor/text-only", null],
    ]);
    expect(sent.map((call) => call.url)).toEqual(["https://router.test/api/v1/models"]);
  });
});
