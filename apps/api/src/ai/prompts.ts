import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";

export type PromptTemplate = { name: string; text: string; version: string };

export function loadPrompt(path: string): PromptTemplate {
  const text = readFileSync(path, "utf8");
  const name = basename(path, ".md");
  const hash = createHash("sha256").update(text).digest("hex").slice(0, 12);
  return { name, text, version: `${name}@${hash}` };
}

export function builtInPrompt(name: "quiz-extraction" | "answer-grading" | "json-output"): PromptTemplate {
  return loadPrompt(join(import.meta.dirname, "prompts", `${name}.md`));
}

export function fillPrompt(template: PromptTemplate, values: Record<string, string | number>): string {
  const used = new Set<string>();
  const filled = template.text.replace(/\{\{(\w+)\}\}/g, (placeholder, key: string) => {
    const value = values[key];
    if (value === undefined) throw new Error(`Prompt ${template.name} has no value for ${placeholder}`);
    used.add(key);
    return String(value);
  });
  const unused = Object.keys(values).filter((key) => !used.has(key));
  if (unused.length > 0) throw new Error(`Prompt ${template.name} doesn't use ${unused.join(", ")}`);
  return filled;
}
