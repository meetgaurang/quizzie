import type { ChildQuizSummary } from "@quizzie/contract";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRightIcon, CircleCheckIcon, ClockIcon, HourglassIcon, ListChecksIcon, TrophyIcon } from "lucide-react";
import { ChildMessage, ChildShell } from "@/components/child-shell";
import { SignOutDeviceButton } from "@/components/sign-out-device-button";
import { TabCount } from "@/components/tab-count";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DeviceSignedOutError, getChildHome } from "@/lib/child-api";
import { durationText, scoreText } from "@/lib/quiz-labels";

export const Route = createFileRoute("/child/")({
  loader: async () => {
    try {
      return await getChildHome();
    } catch (error) {
      if (error instanceof DeviceSignedOutError) return null;
      throw error;
    }
  },
  component: ChildHomePage,
});

function ChildHomePage() {
  const home = Route.useLoaderData();
  const toDo = home?.quizzes.filter((quiz) => quiz.attempt?.status !== "submitted") ?? [];
  const done = home?.quizzes.filter((quiz) => quiz.attempt?.status === "submitted") ?? [];

  if (!home) {
    return (
      <ChildShell>
        <ChildMessage title="This device isn't set up yet">
          <p>Ask your parent to set it up from the Children page in Quizzie.</p>
          <Button variant="outline" nativeButton={false} render={<Link to="/sign-in" />}>
            I'm a parent: sign in
          </Button>
        </ChildMessage>
      </ChildShell>
    );
  }

  return (
    <ChildShell actions={<SignOutDeviceButton childName={home.childName} />}>
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
        <h1 className="font-heading text-3xl font-semibold">Hi {home.childName}!</h1>
        {home.quizzes.length === 0 ? (
          <p className="rounded-xl border bg-card p-6 text-center text-muted-foreground">
            Nothing to do yet. Quizzes from your parent will show up here.
          </p>
        ) : (
          <Tabs defaultValue={toDo.length === 0 ? "done" : "to-do"} className="gap-4">
            <TabsList variant="line" className="w-full group-data-horizontal/tabs:h-11">
              <TabsTrigger value="to-do" className="gap-1.5 text-base">
                To do <TabCount count={toDo.length} />
              </TabsTrigger>
              <TabsTrigger value="done" className="gap-1.5 text-base">
                Done <TabCount count={done.length} />
              </TabsTrigger>
            </TabsList>
            <TabsContent value="to-do">
              <QuizList quizzes={toDo} empty="All done. Nice work!" />
            </TabsContent>
            <TabsContent value="done">
              <QuizList quizzes={done} empty="Quizzes you finish will show up here." />
            </TabsContent>
          </Tabs>
        )}
      </main>
    </ChildShell>
  );
}

function QuizList({ quizzes, empty }: { quizzes: ChildQuizSummary[]; empty: string }) {
  return (
    <>
      {quizzes.length === 0 ? (
        <p className="rounded-xl border bg-card p-6 text-center text-muted-foreground">{empty}</p>
      ) : (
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
      )}
    </>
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
