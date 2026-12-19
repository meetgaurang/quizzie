import { type AiProvider, AiProviderError, type AiReply, type AiRequest, type AiUsage } from "./provider.ts";

export type SchemaSent = "as_output_format" | "in_prompt";

export type Completion = { reply: AiReply; durationMs: number } | { error: AiProviderError };

export type CompleteOptions = {
  provider: AiProvider;
  request: (schemaSent: SchemaSent) => AiRequest;
  schemaSent: { current: SchemaSent };
  sleep: (ms: number) => Promise<void>;
  onFailure: (error: AiProviderError, durationMs: number) => Promise<void>;
};

export const NO_USAGE: AiUsage = { inputTokens: null, cachedInputTokens: null, outputTokens: null, costUsd: null };

const TRANSPORT_RETRIES = 2;
const MAX_WAIT_SECONDS = 60;

export function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function completeWithRetries(options: CompleteOptions): Promise<Completion> {
  const { provider, schemaSent } = options;
  for (let retry = 0; ; retry++) {
    const started = performance.now();
    try {
      const reply = await provider.complete(options.request(schemaSent.current));
      return { reply, durationMs: Math.round(performance.now() - started) };
    } catch (caught) {
      const error =
        caught instanceof AiProviderError ? caught : new AiProviderError("unexpected", (caught as Error).message);
      await options.onFailure(error, Math.round(performance.now() - started));
      if (error.kind === "bad_request" && schemaSent.current === "as_output_format") {
        schemaSent.current = "in_prompt";
        retry--;
        continue;
      }
      if (!error.retryable || retry >= TRANSPORT_RETRIES) return { error };
      const waitSeconds = Math.min(error.retryAfterSeconds ?? 2 * 4 ** retry, MAX_WAIT_SECONDS);
      await options.sleep(waitSeconds * 1000);
    }
  }
}

export function stripFences(text: string): string {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*\n([\s\S]*?)\n?```$/.exec(trimmed);
  return fenced?.[1] ?? trimmed;
}

export function issuePath(path: PropertyKey[]): string {
  return path
    .map((part) => (typeof part === "number" ? `[${part}]` : `.${String(part)}`))
    .join("")
    .replace(/^\./, "");
}
