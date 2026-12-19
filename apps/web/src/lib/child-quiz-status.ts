import type { FinishedChild } from "@quizzie/contract";
import { agoText, scoreText } from "@/lib/quiz-labels";

export type ChildQuizStatus =
  | { kind: "not_assigned" }
  | { kind: "to_do" }
  | { kind: "taking"; startedAt: string; finished: FinishedChild | undefined }
  | { kind: "finished"; finished: FinishedChild }
  | { kind: "reassigned"; finished: FinishedChild };

type Where = { assigned: boolean; takingSince: string | null; finished: FinishedChild | null | undefined };

export function childQuizStatus({ assigned, takingSince, finished }: Where): ChildQuizStatus {
  if (takingSince) return { kind: "taking", startedAt: takingSince, finished: finished ?? undefined };
  if (finished) return { kind: finished.next === "reassigned" ? "reassigned" : "finished", finished };
  return assigned ? { kind: "to_do" } : { kind: "not_assigned" };
}

export function finishedOf(status: ChildQuizStatus): FinishedChild | undefined {
  return status.kind === "not_assigned" || status.kind === "to_do" ? undefined : status.finished;
}

export function statusParts(status: ChildQuizStatus, now: number): string[] {
  switch (status.kind) {
    case "not_assigned":
      return ["Not assigned"];
    case "to_do":
      return ["To do"];
    case "taking":
      return ["Taking it now", `started ${agoText(status.startedAt, now)}`];
    case "reassigned":
      return ["Reassigned", `last time ${scoreText(status.finished.marks)}`];
    case "finished": {
      const { finished } = status;
      return [
        `Finished ${agoText(finished.lastSubmittedAt, now)}`,
        scoreText(finished.marks),
        ...(finished.attemptsSubmitted > 1 ? [`${finished.attemptsSubmitted} attempts`] : []),
      ];
    }
  }
}
