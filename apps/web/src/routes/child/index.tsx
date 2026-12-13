import { createFileRoute, Link } from "@tanstack/react-router";
import { ClockIcon, ListChecksIcon } from "lucide-react";
import { ChildMessage, ChildShell } from "@/components/child-shell";
import { SignOutDeviceButton } from "@/components/sign-out-device-button";
import { Button } from "@/components/ui/button";
import { DeviceSignedOutError, getChildHome } from "@/lib/child-api";
import { durationText } from "@/lib/quiz-labels";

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
        <h1 className="font-heading text-3xl font-semibold">Hi {home.childName}</h1>
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">Your quizzes</h2>
          {home.quizzes.length === 0 ? (
            <p className="rounded-xl border bg-card p-6 text-center text-muted-foreground">
              Nothing to do yet. Quizzes from your parent will show up here.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {home.quizzes.map((quiz) => (
                <li key={quiz.quizId} className="flex flex-col gap-2 rounded-xl border bg-card p-4">
                  <span className="text-lg font-medium">{quiz.title}</span>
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
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </ChildShell>
  );
}
