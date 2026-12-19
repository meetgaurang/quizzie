import type { AnsweredRow, Marks, QuestionOutcome, ResultView } from "@quizzie/contract";
import { CheckIcon, CircleDotIcon, HourglassIcon, LoaderCircleIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";
import { ChildMessage } from "@/components/child-shell";
import { scoreText } from "@/lib/quiz-labels";
import { cn } from "@/lib/utils";

type Props = { marks: Marks | null; result: ResultView; timedOut: boolean };

export function QuizResult({ marks, result, timedOut }: Props) {
  const title = timedOut ? "Time's up! Your answers are in" : "You've done this quiz";
  if (!marks || result.level === "nothing") {
    return (
      <ChildMessage title={timedOut ? title : "Your answers are in"}>
        <p>Well done for finishing it.</p>
      </ChildMessage>
    );
  }
  if (result.level === "score_only") {
    return (
      <ChildMessage title={title}>
        <Score marks={marks} />
      </ChildMessage>
    );
  }
  const rows: (AnsweredRow | { number: number; outcome: QuestionOutcome })[] = result.questions;
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-4 py-6 sm:px-6">
      <section className="flex flex-col items-center gap-2 rounded-xl border bg-card px-4 py-6 text-center">
        <h1 className="font-heading text-2xl font-semibold text-balance">{title}</h1>
        <Score marks={marks} />
      </section>
      <ol className="flex flex-col gap-3">
        {rows.map((row) => (
          <li key={row.number} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-medium">Question {row.number}</h2>
              <OutcomeBadge outcome={row.outcome} />
            </div>
            {"prompt" in row && <Answers row={row} />}
          </li>
        ))}
      </ol>
    </div>
  );
}

function Score({ marks }: { marks: Marks }) {
  if (marks.aiMarking) {
    return (
      <p className="flex items-center gap-2 text-muted-foreground [&>svg]:size-4 [&>svg]:shrink-0">
        <LoaderCircleIcon className="animate-spin" />
        Your answers are being marked. Your score will show here in a minute or so.
      </p>
    );
  }
  if (marks.score === null) {
    return (
      <p className="text-muted-foreground">Some answers need marking. Your score will show here once they're marked.</p>
    );
  }
  return <p className="font-heading text-3xl font-semibold text-foreground">You scored {scoreText(marks)}</p>;
}

const OUTCOME_STYLES = {
  correct: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  partially_correct: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  incorrect: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  neutral: "bg-muted text-muted-foreground",
};

function outcomeLook(outcome: QuestionOutcome): { label: string; icon: ReactNode; style: string } {
  if (outcome.kind === "awaiting_marking") {
    return { label: "Waiting to be marked", icon: <HourglassIcon />, style: OUTCOME_STYLES.neutral };
  }
  if (outcome.kind === "points") {
    const { pointsAwarded, maxPoints } = outcome;
    const style =
      pointsAwarded >= maxPoints
        ? OUTCOME_STYLES.correct
        : pointsAwarded > 0
          ? OUTCOME_STYLES.partially_correct
          : OUTCOME_STYLES.incorrect;
    return { label: `${pointsAwarded} / ${maxPoints} points`, icon: <CircleDotIcon />, style };
  }
  if (outcome.result === "correct") return { label: "Correct", icon: <CheckIcon />, style: OUTCOME_STYLES.correct };
  if (outcome.result === "partially_correct") {
    return { label: "Partly right", icon: <CircleDotIcon />, style: OUTCOME_STYLES.partially_correct };
  }
  return { label: "Not right", icon: <XIcon />, style: OUTCOME_STYLES.incorrect };
}

export function OutcomeBadge({ outcome }: { outcome: QuestionOutcome }) {
  const { label, icon, style } = outcomeLook(outcome);
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-sm font-medium [&>svg]:size-4",
        style,
      )}
    >
      {icon}
      {label}
    </span>
  );
}

function Answers({ row }: { row: AnsweredRow }) {
  const correct = row.outcome.kind === "result" && row.outcome.result === "correct";
  return (
    <>
      <p className="whitespace-pre-line">{row.prompt}</p>
      <AnswerLines title="Your answer" lines={row.yourAnswer} empty="Not answered" />
      {!correct && row.correctAnswer && <AnswerLines title="Correct answer" lines={row.correctAnswer} />}
    </>
  );
}

export function AnswerLines({ title, lines, empty }: { title: string; lines: string[] | null; empty?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-muted/50 px-3 py-2">
      <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>
      {lines ? (
        <p className="whitespace-pre-line leading-7">{lines.join("\n")}</p>
      ) : (
        <p className="text-muted-foreground italic">{empty}</p>
      )}
    </div>
  );
}
