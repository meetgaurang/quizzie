import type { Database } from "../db/client.ts";
import { aiCalls } from "../db/schema.ts";
import type { AiCallKind, AiCallOrigin } from "./call-record.ts";
import type { ExtractionCall } from "./extraction.ts";

export type CallContext = {
  origin: AiCallOrigin;
  kind: AiCallKind;
  accountId: string | null;
  quizId?: string | null;
};

export function recordCallsIn(db: Database, context: CallContext) {
  return async (call: ExtractionCall): Promise<void> => {
    await db.insert(aiCalls).values({
      runId: call.runId,
      attempt: call.attempt,
      origin: context.origin,
      kind: context.kind,
      accountId: context.accountId,
      quizId: context.quizId ?? null,
      provider: call.provider,
      model: call.model,
      promptVersion: call.promptVersion,
      status: call.status,
      problems: call.problems,
      error: call.error,
      response: call.response,
      replyText: call.replyText,
      inputTokens: call.usage.inputTokens,
      cachedInputTokens: call.usage.cachedInputTokens,
      outputTokens: call.usage.outputTokens,
      costUsd: call.usage.costUsd,
      durationMs: call.durationMs,
    });
  };
}
