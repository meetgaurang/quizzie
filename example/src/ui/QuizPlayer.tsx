import { useMemo, useState } from "react";
import { finalAnswer, type Answer } from "../quiz/answers";
import { buildEvaluationFile, type EvaluationFile } from "../quiz/evaluation";
import type { Quiz } from "../quiz/schema";
import { toAnswerFreeView, type ViewQuestion } from "../quiz/view";
import { QuestionView } from "./QuestionView";
import { ContextPanel } from "./shared";

type Props = {
  quiz: Quiz;
  onExit: () => void;
  onFinish: (file: EvaluationFile) => void;
};

function submittedAnswer(question: ViewQuestion, answer: Answer | null): Answer | null {
  if (question.type === "ordering" && answer === null) {
    return { type: "ordering", order: question.items.map((item) => item.id) };
  }
  return finalAnswer(answer);
}

const buttonBase =
  "rounded-lg px-4 py-2.5 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40";
const primaryButton = `${buttonBase} bg-indigo-600 text-white shadow-sm hover:bg-indigo-500`;
const secondaryButton = `${buttonBase} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;

export function QuizPlayer({ quiz, onExit, onFinish }: Props) {
  const view = useMemo(() => toAnswerFreeView(quiz), [quiz]);
  const [startedAt] = useState(() => new Date());
  const [index, setIndex] = useState(0);
  const [reviewing, setReviewing] = useState(false);
  const [answers, setAnswers] = useState<Record<string, Answer | null>>({});

  const total = view.questions.length;
  const question = view.questions[index];
  const context = question?.contextId ? (view.contexts.find((c) => c.id === question.contextId) ?? null) : null;
  const answeredIds = new Set(
    view.questions.filter((q) => submittedAnswer(q, answers[q.id] ?? null) !== null).map((q) => q.id),
  );

  const goTo = (next: number) => {
    setReviewing(false);
    setIndex(next);
    window.scrollTo({ top: 0 });
  };

  const finish = () => {
    const submitted = Object.fromEntries(view.questions.map((q) => [q.id, submittedAnswer(q, answers[q.id] ?? null)]));
    onFinish(buildEvaluationFile(quiz, submitted, startedAt, new Date(), crypto.randomUUID()));
  };

  const progress = reviewing ? 100 : Math.round((index / total) * 100);

  return (
    <div className="grid gap-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">{quiz.subject}</p>
          <h1 className="text-xl font-semibold text-slate-900">{quiz.title}</h1>
        </div>
        <button type="button" onClick={onExit} className="text-sm text-slate-500 underline-offset-4 hover:text-slate-800 hover:underline">
          Leave quiz
        </button>
      </div>

      <div>
        <div className="flex justify-between text-xs text-slate-500">
          <span>{reviewing ? "Review" : `Question ${index + 1} of ${total}`}</span>
          <span>
            {answeredIds.size} of {total} answered
          </span>
        </div>
        <div
          className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
        >
          <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${progress}%` }} />
        </div>
      </div>

      {reviewing || !question ? (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Ready to finish?</h2>
          <p className="mt-1 text-sm text-slate-600">
            {answeredIds.size === total
              ? "You have answered every question."
              : `${total - answeredIds.size} of ${total} questions have no answer yet. Unanswered questions score 0.`}
          </p>
          <ol className="mt-4 flex flex-wrap gap-2">
            {view.questions.map((q, i) => {
              const answered = answeredIds.has(q.id);
              return (
                <li key={q.id}>
                  <button
                    type="button"
                    onClick={() => goTo(i)}
                    aria-label={`Question ${i + 1}, ${answered ? "answered" : "not answered"}`}
                    className={`h-10 w-10 rounded-lg border text-sm font-semibold transition ${
                      answered
                        ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                        : "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                    }`}
                  >
                    {i + 1}
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="mt-6 flex justify-between">
            <button type="button" onClick={() => goTo(total - 1)} className={secondaryButton}>
              Back
            </button>
            <button type="button" onClick={finish} className={primaryButton}>
              Finish and download evaluation file
            </button>
          </div>
        </section>
      ) : (
        <>
          {context && <ContextPanel context={context} />}
          <QuestionView
            question={question}
            answer={answers[question.id] ?? null}
            onChange={(answer) => setAnswers((prev) => ({ ...prev, [question.id]: answer }))}
          />
          <div className="flex justify-between">
            <button type="button" onClick={() => goTo(index - 1)} disabled={index === 0} className={secondaryButton}>
              Previous
            </button>
            {index < total - 1 ? (
              <button type="button" onClick={() => goTo(index + 1)} className={primaryButton}>
                Next
              </button>
            ) : (
              <button type="button" onClick={() => setReviewing(true)} className={primaryButton}>
                Review and finish
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
