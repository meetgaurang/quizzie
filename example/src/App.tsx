import { useState } from "react";
import { evaluationFileName, type EvaluationFile } from "./quiz/evaluation";
import { quizzes } from "./quiz/load";
import { downloadJson } from "./ui/download";
import { QuizList } from "./ui/QuizList";
import { QuizPlayer } from "./ui/QuizPlayer";
import { Results } from "./ui/Results";

type Screen = { name: "list" } | { name: "quiz"; quizId: string } | { name: "results"; file: EvaluationFile };

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: "list" });
  const backToList = () => setScreen({ name: "list" });
  const activeQuiz = screen.name === "quiz" ? quizzes.find((q) => q.quizId === screen.quizId) : undefined;

  const finish = (file: EvaluationFile) => {
    downloadJson(evaluationFileName(file), file);
    setScreen({ name: "results", file });
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <button type="button" onClick={backToList} className="text-lg font-bold tracking-tight text-indigo-700">
            Quizzie
          </button>
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">Example</span>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8">
        {screen.name === "results" ? (
          <Results
            file={screen.file}
            fileName={evaluationFileName(screen.file)}
            onDownload={() => downloadJson(evaluationFileName(screen.file), screen.file)}
            onBack={backToList}
          />
        ) : activeQuiz ? (
          <QuizPlayer key={activeQuiz.quizId} quiz={activeQuiz} onExit={backToList} onFinish={finish} />
        ) : (
          <QuizList
            quizzes={quizzes}
            onStart={(quizId) => {
              setScreen({ name: "quiz", quizId });
              window.scrollTo({ top: 0 });
            }}
          />
        )}
      </main>
    </div>
  );
}
