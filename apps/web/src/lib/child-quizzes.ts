import type { ChildQuizSummary } from "@quizzie/contract";

export function splitQuizzes(quizzes: ChildQuizSummary[]) {
  return {
    toDo: quizzes.filter((quiz) => quiz.attempt?.status !== "submitted"),
    done: quizzes.filter((quiz) => quiz.attempt?.status === "submitted"),
  };
}
