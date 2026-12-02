import type { Quiz } from "../quiz/schema";
import { levelText, TYPE_LABELS } from "./shared";

type Props = {
  quizzes: Quiz[];
  onStart: (quizId: string) => void;
};

export function QuizList({ quizzes, onStart }: Props) {
  return (
    <div>
      <h1 className="text-2xl font-semibold text-slate-900">Example quizzes</h1>
      <p className="mt-1 text-slate-600">
        Pick a quiz to try the quiz screen. When you finish, an evaluation file is downloaded for AI grading.
      </p>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2">
        {quizzes.map((quiz) => {
          const totalPoints = quiz.questions.reduce((sum, q) => sum + q.points, 0);
          const types = [...new Set(quiz.questions.map((q) => q.type))];
          return (
            <li key={quiz.quizId} className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold uppercase tracking-wide text-indigo-600">{quiz.subject}</span>
                {quiz.level && <span className="text-slate-500">{levelText(quiz.level)}</span>}
              </p>
              <h2 className="mt-1 text-lg font-semibold text-slate-900">{quiz.title}</h2>
              <p className="mt-2 flex-1 text-sm text-slate-600">{quiz.description}</p>
              <p className="mt-4 text-sm text-slate-500">
                {quiz.questions.length} questions · {totalPoints} points
              </p>
              <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Question types">
                {types.map((type) => (
                  <li key={type} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700">
                    {TYPE_LABELS[type]}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => onStart(quiz.quizId)}
                className="mt-5 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2"
              >
                Start quiz
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
