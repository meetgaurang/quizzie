import type { AnswerFreeView } from "@quizzie/contract";
import { durationText, totalPointsText } from "@/lib/quiz-labels";

export function QuizHeading({ view }: { view: AnswerFreeView }) {
  const count = view.questions.length;
  const details = [`${count} ${count === 1 ? "question" : "questions"}`];
  if (view.showQuestionPoints) details.push(totalPointsText(view.questions));
  if (view.timeLimit) details.push(durationText(view.timeLimit.minutes));
  return (
    <div className="flex flex-col gap-2">
      <h1 className="font-heading text-2xl font-semibold text-balance">{view.title}</h1>
      <p className="text-muted-foreground">{details.join(" · ")}</p>
    </div>
  );
}
