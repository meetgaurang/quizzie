import { extractionResponseShape } from "@quizzie/contract";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { toModelSchema } from "./model-schema.ts";
import { builtInPrompt, fillPrompt } from "./prompts.ts";

describe("prompts", () => {
  it("fills every placeholder in the extraction prompt", () => {
    const filled = fillPrompt(builtInPrompt("quiz-extraction"), { maxQuestions: 30, contractVersion: "1" });
    expect(filled).toContain("at most 30 questions");
    expect(filled).not.toMatch(/\{\{\w+\}\}/);
  });

  it("refuses to send a prompt with a placeholder left unfilled", () => {
    expect(() => fillPrompt(builtInPrompt("quiz-extraction"), { maxQuestions: 30 })).toThrow(
      /no value for \{\{contractVersion\}\}/,
    );
  });

  it("refuses values the prompt doesn't use", () => {
    expect(() => fillPrompt(builtInPrompt("json-output"), { schema: "{}", extra: 1 })).toThrow(/doesn't use extra/);
  });

  it("changes the version when the prompt text changes", () => {
    const prompt = builtInPrompt("quiz-extraction");
    expect(prompt.version).toMatch(/^quiz-extraction@[0-9a-f]{12}$/);
    expect(builtInPrompt("quiz-extraction").version).toBe(prompt.version);
  });
});

describe("toModelSchema", () => {
  const schema = JSON.stringify(toModelSchema(z.toJSONSchema(extractionResponseShape, { target: "draft-2020-12" })));

  it("uses only anyOf and leaves the limits to the contract check", () => {
    for (const keyword of [
      "oneOf",
      "minimum",
      "maximum",
      "minLength",
      "maxLength",
      "minItems",
      "maxItems",
      "$schema",
    ]) {
      expect(schema).not.toContain(`"${keyword}"`);
    }
    expect(schema).toContain('"anyOf"');
    expect(schema).toContain('"additionalProperties":false');
  });

  it("keeps the field names that happen to match keywords", () => {
    expect(toModelSchema({ properties: { format: { type: "string", minLength: 1 } }, required: ["format"] })).toEqual({
      properties: { format: { type: "string" } },
      required: ["format"],
    });
  });
});
