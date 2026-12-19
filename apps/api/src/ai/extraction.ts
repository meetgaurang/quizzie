import { randomUUID } from "node:crypto";
import {
  CONTRACT_VERSION,
  type ExtractionResponse,
  type ExtractionSource,
  extractionRequestSchema,
  extractionResponseSchema,
  extractionResponseShape,
} from "@quizzie/contract";
import { z } from "zod";
import type { AiCallLog } from "./call-record.ts";
import { completeWithRetries, defaultSleep, issuePath, NO_USAGE, type SchemaSent, stripFences } from "./complete.ts";
import { toModelSchema } from "./model-schema.ts";
import { builtInPrompt, fillPrompt, type PromptTemplate } from "./prompts.ts";
import {
  type AiErrorKind,
  type AiFile,
  type AiMessage,
  type AiProvider,
  AiProviderError,
  type ModelCapabilities,
} from "./provider.ts";

export type ExtractionFile = AiFile & { pageCount: number | null };

export type ExtractionInput = {
  model: string;
  files: ExtractionFile[];
  maxQuestions: number;
  prompt?: PromptTemplate;
};

export type ExtractionCall = AiCallLog;

export type ExtractionResult =
  | {
      ok: true;
      response: ExtractionResponse;
      calls: ExtractionCall[];
      capabilities: ModelCapabilities;
      schemaSent: SchemaSent;
    }
  | {
      ok: false;
      reason: string;
      problems: string[];
      calls: ExtractionCall[];
      capabilities: ModelCapabilities | null;
      schemaSent: SchemaSent | null;
    };

export type { SchemaSent };

export type ExtractionDependencies = {
  provider: AiProvider;
  maxOutputTokens: number;
  recordCall?: (call: ExtractionCall) => Promise<void>;
  sleep?: (ms: number) => Promise<void>;
};

export const SCHEMA_NAME = "quiz_extraction";
const CORRECTIVE_ATTEMPTS = 1;
const MAX_PROBLEMS_SENT_BACK = 40;

const modelSchema = toModelSchema(z.toJSONSchema(extractionResponseShape, { target: "draft-2020-12" })) as Record<
  string,
  unknown
>;

const REASONS: Record<AiErrorKind, string> = {
  rate_limited: "The AI service is busy. Try again in a few minutes.",
  unavailable: "The AI service isn't available right now. Try again later.",
  timed_out: "The AI took too long to reply.",
  refused: "The AI declined to process these files.",
  too_large: "The files are too large for this model.",
  unknown_model: "That model isn't available.",
  not_allowed: "The AI service refused the request. Check the API key and account credit.",
  bad_request: "The AI service couldn't accept the request.",
  unexpected: "The AI service sent a reply that couldn't be used.",
};

function describeSource(source: ExtractionSource): string {
  const kind = source.kind === "pdf" ? "PDF" : "image";
  const pages = source.pageCount === null ? "" : `, ${source.pageCount} ${source.pageCount === 1 ? "page" : "pages"}`;
  return `- ${source.sourceId}: ${source.filename} (${kind}${pages})`;
}

function checkReply(text: string, check: Parameters<typeof extractionResponseSchema>[0]) {
  let json: unknown;
  try {
    json = JSON.parse(stripFences(text));
  } catch (caught) {
    return { json: null, problems: [`The reply is not valid JSON: ${(caught as Error).message}`] };
  }
  const parsed = extractionResponseSchema(check).safeParse(json);
  if (parsed.success) return { json, problems: [], response: parsed.data };
  const problems = parsed.error.issues.map((issue) =>
    issue.path.length > 0 ? `${issuePath(issue.path)}: ${issue.message}` : issue.message,
  );
  return { json, problems };
}

function correction(problems: string[]): string {
  const listed = problems.slice(0, MAX_PROBLEMS_SENT_BACK).map((problem) => `- ${problem}`);
  if (problems.length > MAX_PROBLEMS_SENT_BACK) listed.push(`- …and ${problems.length - MAX_PROBLEMS_SENT_BACK} more`);
  return [
    "Your reply doesn't meet the rules. Problems found:",
    ...listed,
    "",
    "Reply again with the whole corrected JSON object, following every rule.",
  ].join("\n");
}

export async function extractQuiz(deps: ExtractionDependencies, input: ExtractionInput): Promise<ExtractionResult> {
  const { provider } = deps;
  const sleep = deps.sleep ?? defaultSleep;
  const record = deps.recordCall ?? (async () => {});
  const prompt = input.prompt ?? builtInPrompt("quiz-extraction");
  const runId = randomUUID();
  const calls: ExtractionCall[] = [];

  let capabilities: ModelCapabilities;
  try {
    capabilities = await provider.capabilities(input.model);
  } catch (caught) {
    const kind = caught instanceof AiProviderError ? caught.kind : "unexpected";
    return { ok: false, reason: REASONS[kind], problems: [], calls, capabilities: null, schemaSent: null };
  }

  const request = extractionRequestSchema.parse({
    contractVersion: CONTRACT_VERSION,
    sources: input.files.map((file, index) => ({
      sourceId: `s${index + 1}`,
      kind: file.kind,
      filename: file.filename,
      pageCount: file.pageCount,
    })),
    options: { maxQuestions: input.maxQuestions },
  });
  const check = { sources: request.sources, maxQuestions: input.maxQuestions };

  const instructions = fillPrompt(prompt, { maxQuestions: input.maxQuestions, contractVersion: CONTRACT_VERSION });
  const schemaInPrompt = fillPrompt(builtInPrompt("json-output"), { schema: JSON.stringify(modelSchema) });
  const schemaSent: { current: SchemaSent } = {
    current: capabilities.enforcesJsonSchema ? "as_output_format" : "in_prompt",
  };
  const messages: AiMessage[] = [
    {
      role: "user",
      text: ["The sources, in order:", ...request.sources.map(describeSource), "", "Extract the quiz."].join("\n"),
    },
  ];
  const maxOutputTokens = Math.min(deps.maxOutputTokens, capabilities.maxOutputTokens ?? Number.POSITIVE_INFINITY);

  async function saveCall(call: Omit<ExtractionCall, "runId" | "attempt" | "provider" | "model" | "promptVersion">) {
    const full: ExtractionCall = {
      runId,
      attempt: calls.length + 1,
      provider: provider.name,
      model: input.model,
      promptVersion: prompt.version,
      ...call,
    };
    calls.push(full);
    await record(full);
  }

  function complete() {
    return completeWithRetries({
      provider,
      schemaSent,
      sleep,
      request: (sent) => ({
        model: input.model,
        system: sent === "in_prompt" ? `${instructions}\n\n${schemaInPrompt}` : instructions,
        files: input.files,
        messages,
        jsonSchema: sent === "as_output_format" ? { name: SCHEMA_NAME, schema: modelSchema } : null,
        maxOutputTokens,
      }),
      onFailure: (error, durationMs) =>
        saveCall({
          status: "failed",
          problems: [],
          error: `${error.kind}: ${error.message}`,
          response: null,
          replyText: null,
          usage: NO_USAGE,
          durationMs,
        }),
    });
  }

  for (let correctiveAttempt = 0; ; correctiveAttempt++) {
    const outcome = await complete();
    if ("error" in outcome) {
      return {
        ok: false,
        reason: REASONS[outcome.error.kind],
        problems: [],
        calls,
        capabilities,
        schemaSent: schemaSent.current,
      };
    }
    const { reply, durationMs } = outcome;
    const base = { replyText: reply.text, usage: reply.usage, durationMs };

    if (reply.ending === "refused") {
      await saveCall({ ...base, status: "failed", problems: [], error: "refused", response: null });
      return { ok: false, reason: REASONS.refused, problems: [], calls, capabilities, schemaSent: schemaSent.current };
    }
    if (reply.ending === "truncated") {
      const problem = `The reply was cut off at the output limit (${maxOutputTokens} tokens)`;
      await saveCall({ ...base, status: "invalid", problems: [problem], error: null, response: null });
      return {
        ok: false,
        reason: "The quiz is too long for one reply from this model.",
        problems: [problem],
        calls,
        capabilities,
        schemaSent: schemaSent.current,
      };
    }

    const checked = checkReply(reply.text, check);
    const replyText = checked.json === null ? reply.text : null;
    if (checked.response) {
      await saveCall({ ...base, replyText, status: "succeeded", problems: [], error: null, response: checked.json });
      return { ok: true, response: checked.response, calls, capabilities, schemaSent: schemaSent.current };
    }
    await saveCall({
      ...base,
      replyText,
      status: "invalid",
      problems: checked.problems,
      error: null,
      response: checked.json,
    });
    if (correctiveAttempt >= CORRECTIVE_ATTEMPTS) {
      return {
        ok: false,
        reason: "The AI's reply didn't follow the quiz format, even after being asked to fix it.",
        problems: checked.problems,
        calls,
        capabilities,
        schemaSent: schemaSent.current,
      };
    }
    messages.push({ role: "assistant", text: reply.text }, { role: "user", text: correction(checked.problems) });
  }
}
