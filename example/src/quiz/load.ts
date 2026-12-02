import { z } from "zod";
import { quizSchema, type Quiz } from "./schema";

export function parseQuiz(source: string, data: unknown): Quiz {
  const parsed = quizSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error(`Invalid quiz in ${source}:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

const files = import.meta.glob("../../quizzes/*.json", { eager: true, import: "default" });

export const quizzes: Quiz[] = Object.entries(files)
  .map(([path, data]) => parseQuiz(path, data))
  .sort((a, b) => a.title.localeCompare(b.title));
