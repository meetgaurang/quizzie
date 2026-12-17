import { createFileRoute, Link } from "@tanstack/react-router";
import { useChildHome } from "@/components/child-layout";
import { ChildQuizList } from "@/components/child-quiz-list";
import { AppHeader, CrumbPage } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { splitQuizzes } from "@/lib/child-quizzes";

export const Route = createFileRoute("/child/")({
  component: ToDoPage,
});

function ToDoPage() {
  const home = useChildHome();
  const { toDo, done } = splitQuizzes(home.quizzes);
  return (
    <>
      <AppHeader>
        <CrumbPage>To do</CrumbPage>
      </AppHeader>
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
        <h1 className="font-heading text-3xl font-semibold">Hi {home.childName}!</h1>
        <ChildQuizList
          quizzes={toDo}
          empty={
            done.length === 0 ? (
              <p>Nothing to do yet. Quizzes from your parent will show up here.</p>
            ) : (
              <>
                <p>All done. Nice work!</p>
                <Button variant="outline" nativeButton={false} render={<Link to="/child/done" />}>
                  See what you've done
                </Button>
              </>
            )
          }
        />
      </div>
    </>
  );
}
