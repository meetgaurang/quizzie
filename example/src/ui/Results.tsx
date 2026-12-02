import type { EvaluationFile } from "../quiz/evaluation";
import type { Marking } from "../quiz/marking";

type Props = {
  file: EvaluationFile;
  fileName: string;
  onDownload: () => void;
  onBack: () => void;
};

const RESULT_STYLES: Record<Marking["result"], { label: string; className: string }> = {
  correct: { label: "Correct", className: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  partially_correct: { label: "Partly correct", className: "bg-sky-50 text-sky-800 ring-sky-200" },
  incorrect: { label: "Incorrect", className: "bg-rose-50 text-rose-800 ring-rose-200" },
  awaiting_grading: { label: "Awaiting grading", className: "bg-amber-50 text-amber-800 ring-amber-200" },
};

function awaitingLabel(marking: Marking): string {
  if (marking.status === "needs_ai") return "Awaiting AI grading";
  if (marking.status === "needs_parent") return "Awaiting parent grading";
  return RESULT_STYLES[marking.result].label;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-slate-900">{value}</p>
    </div>
  );
}

export function Results({ file, fileName, onDownload, onBack }: Props) {
  const { summary } = file;
  const gradedMax = file.questions
    .filter((q) => q.marking.status === "graded")
    .reduce((sum, q) => sum + q.marking.maxPoints, 0);
  return (
    <div className="grid gap-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Quiz finished</p>
        <h1 className="text-xl font-semibold text-slate-900">{file.quiz.title}</h1>
        <p className="mt-1 text-sm text-slate-600">
          The evaluation file <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[13px]">{fileName}</code> has
          been downloaded. Questions marked “Awaiting AI grading” are in it, ready for an AI to evaluate.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Marked so far" value={`${summary.pointsAwardedSoFar} / ${gradedMax}`} />
        <Stat label="Awaiting AI" value={`${summary.questionsAwaitingAi} of ${summary.totalQuestions}`} />
        <Stat label="Total points" value={`${summary.maxScore}`} />
      </div>

      <ol className="grid gap-2">
        {file.questions.map((q) => {
          const style = RESULT_STYLES[q.marking.result];
          return (
            <li key={q.questionId} className="flex items-center gap-4 rounded-lg border border-slate-200 bg-white p-4">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-700">
                {q.number}
              </span>
              <p className="min-w-0 flex-1 truncate text-sm text-slate-800">{q.question.prompt.replace(/\[\[[^\]]+\]\]/g, "___")}</p>
              <span className="shrink-0 text-sm tabular-nums text-slate-600">
                {q.marking.pointsAwarded ?? "–"} / {q.marking.maxPoints}
              </span>
              <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${style.className}`}>
                {awaitingLabel(q.marking)}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          Back to quizzes
        </button>
        <button
          type="button"
          onClick={onDownload}
          className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500"
        >
          Download evaluation file again
        </button>
      </div>
    </div>
  );
}
