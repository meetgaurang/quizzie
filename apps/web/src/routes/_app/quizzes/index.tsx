import { createFileRoute, Link } from "@tanstack/react-router";
import { BookOpenCheckIcon, ChevronRightIcon, PenLineIcon, PlusIcon, TriangleAlertIcon, UsersIcon } from "lucide-react";
import { AppHeader, CrumbPage, PageBody, PageTitle } from "@/components/page-header";
import { QuizStatusBadge } from "@/components/quiz/quiz-status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { listQuizzes } from "@/lib/api";
import { levelText, toMarkText } from "@/lib/quiz-labels";
import { useAccount } from "@/lib/use-account";

export const Route = createFileRoute("/_app/quizzes/")({
  loader: listQuizzes,
  component: QuizListPage,
});

function QuizButtons({ canImport }: { canImport: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button nativeButton={false} render={<Link to="/quizzes/new" />}>
        <PlusIcon />
        Make a quiz
      </Button>
      {canImport && (
        <Button variant="outline" nativeButton={false} render={<Link to="/quizzes/import" />}>
          Import
        </Button>
      )}
    </div>
  );
}

function QuizListPage() {
  const quizzes = Route.useLoaderData();
  const account = useAccount();
  const childName = new Map(account.profiles.map((profile) => [profile.profileId, profile.name]));

  return (
    <>
      <AppHeader>
        <CrumbPage>Quizzes</CrumbPage>
      </AppHeader>
      <PageBody>
        <PageTitle
          title="Your quizzes"
          description={`Hi ${account.firstName}. Check each quiz, publish it, then assign it to your children.`}
          actions={quizzes.length > 0 && <QuizButtons canImport={account.isAppOwner} />}
        />

        {quizzes.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-muted">
                <BookOpenCheckIcon className="size-6 text-muted-foreground" />
              </span>
              <p className="font-medium">No quizzes yet</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                Upload a worksheet, test or exam paper as a PDF or photo, and the AI turns it into a quiz for you to
                check.
              </p>
              <QuizButtons canImport={account.isAppOwner} />
            </CardContent>
          </Card>
        ) : (
          <Card className="py-0">
            <ul className="divide-y">
              {quizzes.map((quiz) => {
                const level = levelText(quiz.level);
                const children = quiz.assignedProfileIds.map((id) => childName.get(id)).filter(Boolean);
                return (
                  <li key={quiz.quizId}>
                    <Link
                      to="/quizzes/$quizId"
                      params={{ quizId: quiz.quizId }}
                      className="flex items-center gap-3 px-4 py-4 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                    >
                      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{quiz.title}</span>
                          <QuizStatusBadge status={quiz.status} />
                        </span>
                        <span className="text-sm wrap-anywhere text-muted-foreground">
                          {[
                            level,
                            `${quiz.questionCount} ${quiz.questionCount === 1 ? "question" : "questions"}`,
                            account.isAppOwner && quiz.madeBy && `Made by ${quiz.madeBy.model}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                          {quiz.unansweredCount > 0 && (
                            <span className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                              <TriangleAlertIcon className="size-3.5" />
                              {quiz.unansweredCount} {quiz.unansweredCount === 1 ? "question needs" : "questions need"}{" "}
                              an answer
                            </span>
                          )}
                          {quiz.toMark.length > 0 && (
                            <span className="flex items-center gap-1.5 font-medium text-primary">
                              <PenLineIcon className="size-3.5" />
                              {quiz.toMark
                                .map(
                                  (entry) =>
                                    `${childName.get(entry.profileId) ?? "A child"}: ${toMarkText(entry.count)}`,
                                )
                                .join(" · ")}
                            </span>
                          )}
                          {quiz.status === "published" && (
                            <span className="flex items-center gap-1.5 text-muted-foreground">
                              <UsersIcon className="size-3.5" />
                              {children.length > 0
                                ? `Assigned to ${children.join(", ")}`
                                : "Not assigned to anyone yet"}
                            </span>
                          )}
                        </span>
                      </span>
                      <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
      </PageBody>
    </>
  );
}
