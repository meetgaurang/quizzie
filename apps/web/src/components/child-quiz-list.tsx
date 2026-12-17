import type { ChildQuizSummary } from "@quizzie/contract";
import { Link } from "@tanstack/react-router";
import { ChevronRightIcon, CircleCheckIcon, ClockIcon, HourglassIcon, ListChecksIcon, TrophyIcon } from "lucide-react";
import type { ReactNode } from "react";
import { durationText, scoreText } from "@/lib/quiz-labels";

export function ChildQuizList({ quizzes, empty }: { quizzes: ChildQuizSummary[]; empty: ReactNode }) {
  if (quizzes.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border bg-card p-6 text-center text-muted-foreground">
        {empty}
      </div>
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {quizzes.map((quiz) => (
        <li key={quiz.quizId}>
          <Link
            to="/child/quizzes/$quizId"
            params={{ quizId: quiz.quizId }}
            className="flex items-center gap-3 rounded-xl border bg-card p-4 transition-colors hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-2">
              <span className="text-lg font-medium">{quiz.title}</span>
              <QuizFacts quiz={quiz} />
            </span>
            {quiz.attempt?.status === "in_progress" && (
              <span className="shrink-0 rounded-full bg-primary/10 px-3 py-1 text-sm font-medium text-primary">
                Carry on
              </span>
            )}
            <ChevronRightIcon className="size-5 shrink-0 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function QuizFacts({ quiz }: { quiz: ChildQuizSummary }) {
  if (quiz.attempt?.status === "submitted") {
    const { marks } = quiz.attempt;
    const marked = marks?.score != null;
    return (
      <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
        {!marks ? (
          <CircleCheckIcon className="size-4" />
        ) : marked ? (
          <TrophyIcon className="size-4" />
        ) : (
          <HourglassIcon className="size-4" />
        )}
        {marks ? (marked ? `Scored ${scoreText(marks)}` : scoreText(marks)) : "Done"}
      </span>
    );
  }
  return (
    <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <ListChecksIcon className="size-4" />
        {quiz.questionCount} {quiz.questionCount === 1 ? "question" : "questions"}
      </span>
      {quiz.durationMinutes && (
        <span className="flex items-center gap-1.5">
          <ClockIcon className="size-4" />
          {durationText(quiz.durationMinutes)}
        </span>
      )}
    </span>
  );
}
