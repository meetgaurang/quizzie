import { createFileRoute, Link } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { listQuizzes } from "@/lib/api";
import { levelText } from "@/lib/quiz-labels";
import { useAccount } from "@/lib/use-account";

export const Route = createFileRoute("/_app/quizzes/")({
  loader: listQuizzes,
  component: QuizListPage,
});

function QuizListPage() {
  const quizzes = Route.useLoaderData();
  const account = useAccount();
  const childName = new Map(account.profiles.map((profile) => [profile.profileId, profile.name]));

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-semibold">Your quizzes</h1>
          <p className="text-sm text-muted-foreground">
            Hi {account.firstName}. Check each quiz, then give it to your children.
          </p>
        </div>
        <Link to="/quizzes/import" className={buttonVariants()}>
          Import a quiz
        </Link>
      </div>

      {quizzes.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No quizzes yet</CardTitle>
            <CardDescription>
              Import a quiz to get started. Making quizzes from your own PDFs and photos comes in a later step.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {quizzes.map((quiz) => {
            const level = levelText(quiz.level);
            const children = quiz.assignedProfileIds.map((id) => childName.get(id)).filter(Boolean);
            return (
              <li key={quiz.quizId}>
                <Link
                  to="/quizzes/$quizId"
                  params={{ quizId: quiz.quizId }}
                  className="block rounded-xl focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <Card className="transition-colors hover:bg-muted/40">
                    <CardHeader>
                      <CardTitle className="flex flex-wrap items-center gap-2">
                        {quiz.title}
                        <Badge variant={quiz.status === "published" ? "default" : "outline"}>
                          {quiz.status === "published" ? "Published" : "Draft"}
                        </Badge>
                      </CardTitle>
                      <CardDescription>
                        {[level, `${quiz.questionCount} ${quiz.questionCount === 1 ? "question" : "questions"}`]
                          .filter(Boolean)
                          .join(" · ")}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      {quiz.unansweredCount > 0 && (
                        <span className="text-amber-700 dark:text-amber-400">
                          {quiz.unansweredCount} {quiz.unansweredCount === 1 ? "question needs" : "questions need"} an
                          answer
                        </span>
                      )}
                      <span>{children.length > 0 ? `Given to ${children.join(", ")}` : "Not given to anyone yet"}</span>
                    </CardContent>
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
