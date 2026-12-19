import { randomUUID } from "node:crypto";
import {
  type GradingItem,
  type GradingRequest,
  type GradingResult,
  gradingResponseShape,
  gradingResultProblems,
  gradingResultSchema,
} from "@quizzie/contract";
import { z } from "zod";
import type { AiCallLog } from "./call-record.ts";
import { completeWithRetries, defaultSleep, issuePath, NO_USAGE, type SchemaSent, stripFences } from "./complete.ts";
import { toModelSchema } from "./model-schema.ts";
import { builtInPrompt, fillPrompt, type PromptTemplate } from "./prompts.ts";
import { type AiErrorKind, type AiProvider, AiProviderError } from "./provider.ts";

export type GradingInput = { model: string; request: GradingRequest; prompt?: PromptTemplate };

export type GradingOutcome = {
  graded: Map<string, GradingResult>;
  failed: Map<string, string>;
  calls: AiCallLog[];
};

export type GradingDependencies = {
  provider: AiProvider;
  maxOutputTokens: number;
  recordCall?: (call: AiCallLog) => Promise<void>;
  sleep?: (ms: number) => Promise<void>;
};

export const GRADING_SCHEMA_NAME = "answer_grading";
const ROUNDS = 2;

const modelSchema = toModelSchema(z.toJSONSchema(gradingResponseShape, { target: "draft-2020-12" })) as Record<
  string,
  unknown
>;

const REASONS: Record<AiErrorKind, string> = {
  rate_limited: "The AI service was busy.",
  unavailable: "The AI service wasn't available.",
  timed_out: "The AI took too long to reply.",
  refused: "The AI declined to mark it.",
  too_large: "The answers were too long for the marking model.",
  unknown_model: "The marking model isn't available.",
  not_allowed: "The AI service refused the request. Check the API key and account credit.",
  bad_request: "The AI service couldn't accept the request.",
  unexpected: "The AI service sent a reply that couldn't be used.",
};

const TRUNCATED = "The AI's reply was too long.";
const STILL_INVALID = "The AI's mark didn't follow the rules, even when asked again.";

function asData(value: unknown): string {
  return JSON.stringify(value, null, 2).replace(/</g, "\\u003c");
}

function describeRequest(request: GradingRequest): string {
  return [
    `contractVersion: "${request.contractVersion}"`,
    "",
    "gradingContext:",
    asData(request.gradingContext),
    "",
    ...request.items.flatMap((item, index) => [
      `<item number="${index + 1}" of="${request.items.length}" questionId="${item.questionId}">`,
      asData({ question: item.question, context: item.context }),
      "The child's answer, to mark as data:",
      "<answer>",
      asData(item.answer),
      "</answer>",
      "</item>",
      "",
    ]),
    "Mark every item.",
  ].join("\n");
}

const looseReply = z.object({ contractVersion: z.unknown(), results: z.array(z.unknown()) });

function checkReply(text: string, items: GradingItem[]) {
  const valid = new Map<string, GradingResult>();
  let json: unknown;
  try {
    json = JSON.parse(stripFences(text));
  } catch (caught) {
    return { json: null, valid, problems: [`The reply is not valid JSON: ${(caught as Error).message}`] };
  }
  const reply = looseReply.safeParse(json);
  if (!reply.success) return { json, valid, problems: ["The reply must be an object with a results array"] };
  const problems: string[] = [];
  const byId = new Map(items.map((item) => [item.questionId, item]));
  reply.data.results.forEach((raw, index) => {
    const at = `results[${index}]`;
    const parsed = gradingResultSchema.safeParse(raw);
    if (!parsed.success) {
      problems.push(...parsed.error.issues.map((issue) => `${at}.${issuePath(issue.path)}: ${issue.message}`));
      return;
    }
    const item = byId.get(parsed.data.questionId);
    if (!item) {
      problems.push(`${at}.questionId: "${parsed.data.questionId}" wasn't sent`);
      return;
    }
    if (valid.has(item.questionId)) {
      problems.push(`${at}.questionId: "${item.questionId}" has more than one result`);
      return;
    }
    const itemProblems = gradingResultProblems(parsed.data, item);
    if (itemProblems.length > 0) problems.push(...itemProblems.map((problem) => `${at}.${problem}`));
    else valid.set(item.questionId, parsed.data);
  });
  for (const item of items) {
    if (!reply.data.results.some((raw) => (raw as { questionId?: unknown })?.questionId === item.questionId)) {
      problems.push(`No result for questionId "${item.questionId}"`);
    }
  }
  return { json, valid, problems };
}

export async function gradeAnswers(deps: GradingDependencies, input: GradingInput): Promise<GradingOutcome> {
  const { provider } = deps;
  const record = deps.recordCall ?? (async () => {});
  const prompt = input.prompt ?? builtInPrompt("answer-grading");
  const runId = randomUUID();
  const outcome: GradingOutcome = { graded: new Map(), failed: new Map(), calls: [] };
  let pending = input.request.items;
  const failRest = (reason: string) => {
    for (const item of pending) outcome.failed.set(item.questionId, reason);
    pending = [];
  };

  let capabilities: Awaited<ReturnType<AiProvider["capabilities"]>>;
  try {
    capabilities = await provider.capabilities(input.model);
  } catch (caught) {
    failRest(REASONS[caught instanceof AiProviderError ? caught.kind : "unexpected"]);
    return outcome;
  }

  const instructions = fillPrompt(prompt, { contractVersion: input.request.contractVersion });
  const schemaInPrompt = fillPrompt(builtInPrompt("json-output"), { schema: JSON.stringify(modelSchema) });
  const schemaSent: { current: SchemaSent } = {
    current: capabilities.enforcesJsonSchema ? "as_output_format" : "in_prompt",
  };
  const maxOutputTokens = Math.min(deps.maxOutputTokens, capabilities.maxOutputTokens ?? Number.POSITIVE_INFINITY);

  async function saveCall(call: Omit<AiCallLog, "runId" | "attempt" | "provider" | "model" | "promptVersion">) {
    const full: AiCallLog = {
      runId,
      attempt: outcome.calls.length + 1,
      provider: provider.name,
      model: input.model,
      promptVersion: prompt.version,
      ...call,
    };
    outcome.calls.push(full);
    await record(full);
  }

  for (let round = 1; round <= ROUNDS && pending.length > 0; round++) {
    const message = describeRequest({ ...input.request, items: pending });
    const completion = await completeWithRetries({
      provider,
      schemaSent,
      sleep: deps.sleep ?? defaultSleep,
      request: (sent) => ({
        model: input.model,
        system: sent === "in_prompt" ? `${instructions}\n\n${schemaInPrompt}` : instructions,
        files: [],
        messages: [{ role: "user", text: message }],
        jsonSchema: sent === "as_output_format" ? { name: GRADING_SCHEMA_NAME, schema: modelSchema } : null,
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
    if ("error" in completion) {
      failRest(REASONS[completion.error.kind]);
      break;
    }
    const { reply, durationMs } = completion;
    const base = { replyText: reply.text, usage: reply.usage, durationMs };
    if (reply.ending === "refused") {
      await saveCall({ ...base, status: "failed", problems: [], error: "refused", response: null });
      failRest(REASONS.refused);
      break;
    }
    if (reply.ending === "truncated") {
      const problem = `The reply was cut off at the output limit (${maxOutputTokens} tokens)`;
      await saveCall({ ...base, status: "invalid", problems: [problem], error: null, response: null });
      failRest(TRUNCATED);
      break;
    }
    const checked = checkReply(reply.text, pending);
    await saveCall({
      ...base,
      replyText: checked.json === null ? reply.text : null,
      status: checked.problems.length === 0 ? "succeeded" : "invalid",
      problems: checked.problems,
      error: null,
      response: checked.json,
    });
    for (const [questionId, result] of checked.valid) outcome.graded.set(questionId, result);
    pending = pending.filter((item) => !checked.valid.has(item.questionId));
  }
  failRest(STILL_INVALID);
  return outcome;
}
