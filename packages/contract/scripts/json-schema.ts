import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import {
  accountDetailsInputSchema,
  accountSettingsSchema,
  answerFreeViewSchema,
  answerSchema,
  authConfigSchema,
  childProfileInputSchema,
  extractionRequestSchema,
  extractionResponseShape,
  meResponseSchema,
  parentQuizResponseSchema,
  questionGradingInputSchema,
  quizAssignmentsInputSchema,
  quizDetailsInputSchema,
  quizLevelSchema,
  quizListResponseSchema,
  quizSettingsSchema,
} from "../src/index.ts";

const outputDir = join(import.meta.dirname, "..", "json-schema");

const schemas: Record<string, z.ZodType> = {
  "answer.schema.json": answerSchema,
  "auth-config.schema.json": authConfigSchema,
  "quiz-level.schema.json": quizLevelSchema,
  "me-response.schema.json": meResponseSchema,
  "account-details-input.schema.json": accountDetailsInputSchema,
  "account-settings.schema.json": accountSettingsSchema,
  "child-profile-input.schema.json": childProfileInputSchema,
  "quiz-extraction-request.schema.json": extractionRequestSchema,
  "quiz-extraction-response.schema.json": extractionResponseShape,
  "answer-free-view.schema.json": answerFreeViewSchema,
  "parent-quiz-response.schema.json": parentQuizResponseSchema,
  "quiz-list-response.schema.json": quizListResponseSchema,
  "quiz-details-input.schema.json": quizDetailsInputSchema,
  "quiz-settings.schema.json": quizSettingsSchema,
  "question-grading-input.schema.json": questionGradingInputSchema,
  "quiz-assignments-input.schema.json": quizAssignmentsInputSchema,
};

function render(schema: z.ZodType): string {
  return `${JSON.stringify(z.toJSONSchema(schema, { target: "draft-2020-12" }), null, 2)}\n`;
}

async function readIfExists(path: string): Promise<string | null> {
  try {
    return await readFile(path, "utf8");
  } catch {
    return null;
  }
}

const check = process.argv.includes("--check");
const stale: string[] = [];

await mkdir(outputDir, { recursive: true });
for (const [file, schema] of Object.entries(schemas)) {
  const path = join(outputDir, file);
  const expected = render(schema);
  if (check) {
    if ((await readIfExists(path)) !== expected) stale.push(file);
  } else {
    await writeFile(path, expected);
  }
}

if (stale.length > 0) {
  console.error(
    `JSON Schema files are out of date: ${stale.join(", ")}. Run: pnpm --filter @quizzie/contract json-schema`,
  );
  process.exit(1);
}
