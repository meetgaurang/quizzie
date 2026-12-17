import { createFileRoute } from "@tanstack/react-router";
import { useChildHome } from "@/components/child-layout";
import { ChildQuizList } from "@/components/child-quiz-list";
import { AppHeader, CrumbPage } from "@/components/page-header";
import { splitQuizzes } from "@/lib/child-quizzes";

export const Route = createFileRoute("/child/done")({
  component: DonePage,
});

function DonePage() {
  const { done } = splitQuizzes(useChildHome().quizzes);
  return (
    <>
      <AppHeader>
        <CrumbPage>Done</CrumbPage>
      </AppHeader>
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
        <h1 className="font-heading text-3xl font-semibold">Done</h1>
        <ChildQuizList quizzes={done} empty={<p>Quizzes you finish will show up here.</p>} />
      </div>
    </>
  );
}
