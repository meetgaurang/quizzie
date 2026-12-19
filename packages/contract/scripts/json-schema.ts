import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import {
  extractionRequestSchema,
  extractionResponseShape,
  gradingRequestSchema,
  gradingResponseShape,
} from "../src/index.ts";

const outputDir = join(import.meta.dirname, "..", "json-schema");

const schemas: Record<string, z.ZodType> = {
  "quiz-extraction-request.schema.json": extractionRequestSchema,
  "quiz-extraction-response.schema.json": extractionResponseShape,
  "answer-grading-request.schema.json": gradingRequestSchema,
  "answer-grading-response.schema.json": gradingResponseShape,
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

const extra = (await readdir(outputDir)).filter((file) => file.endsWith(".schema.json") && !(file in schemas));
for (const file of extra) {
  if (!check) await rm(join(outputDir, file));
}

if (check && (stale.length > 0 || extra.length > 0)) {
  const problems = [
    stale.length > 0 ? `out of date: ${stale.join(", ")}` : null,
    extra.length > 0 ? `no longer generated: ${extra.join(", ")}` : null,
  ];
  console.error(
    `JSON Schema files are ${problems.filter(Boolean).join("; ")}. Run: pnpm --filter @quizzie/contract json-schema`,
  );
  process.exit(1);
}
