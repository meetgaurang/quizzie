import { numberingGaps } from "@quizzie/contract";
import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { AssignmentsForm } from "@/components/quiz/assignments-form";
import { DeleteQuizDialog } from "@/components/quiz/delete-quiz-dialog";
import { QuestionReview } from "@/components/quiz/question-review";
import { QuizDetailsDialog } from "@/components/quiz/quiz-details-dialog";
import { QuizSettingsForm } from "@/components/quiz/quiz-settings-form";
import { ContextPanel } from "@/components/quiz-player/shared";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ApiError, errorText, getQuiz, publishQuiz } from "@/lib/api";
import { levelText } from "@/lib/quiz-labels";
import { useAccount } from "@/lib/use-account";

export const Route = createFileRoute("/_app/quizzes/$quizId/")({
  loader: async ({ params }) => {
    try {
      return await getQuiz(params.quizId);
    } catch (error) {
      if (error instanceof ApiError && error.code === "not_found") throw notFound();
      throw error;
    }
  },
  component: QuizReviewPage,
});

function QuizReviewPage() {
  const quiz = Route.useLoaderData();
  const account = useAccount();
  const router = useRouter();
  const reload = () => router.invalidate();
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<{ message: string; problems: string[] } | null>(null);

  const gaps = numberingGaps(quiz.questions);
  const unanswered = quiz.questions.filter((q) => q.answerBasis === "none").length;
  const notes = quiz.sources.filter((source) => source.notes);
  const level = levelText(quiz.level);

  async function publish() {
    setPublishing(true);
    setPublishError(null);
    try {
      await publishQuiz(quiz.quizId);
      await reload();
    } catch (caught) {
      setPublishError({ message: errorText(caught), problems: caught instanceof ApiError ? caught.problems : [] });
    } finally {
      setPublishing(false);
    }
  }

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8">
      <div className="flex flex-col gap-3">
        <Link to="/quizzes" className="text-sm text-muted-foreground hover:text-foreground">
          ← Your quizzes
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-heading text-2xl font-semibold">{quiz.title}</h1>
          <Badge variant={quiz.status === "published" ? "default" : "outline"}>
            {quiz.status === "published" ? "Published" : "Draft"}
          </Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          {[level ?? "No age range set", `${quiz.questions.length} questions`, `version ${quiz.quizVersion}`].join(
            " · ",
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          {quiz.status === "draft" && (
            <Button size="sm" onClick={() => void publish()} disabled={publishing}>
              {publishing ? "Publishing…" : "Publish"}
            </Button>
          )}
          <Link
            to="/quizzes/$quizId/preview"
            params={{ quizId: quiz.quizId }}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Preview as a child
          </Link>
          <QuizDetailsDialog quiz={quiz} onSaved={reload} />
          <DeleteQuizDialog quiz={quiz} />
        </div>
      </div>

      {publishError && (
        <Alert variant="destructive">
          <AlertTitle>{publishError.message}</AlertTitle>
          {publishError.problems.length > 0 && (
            <AlertDescription>
              <ul className="list-disc pl-4">
                {publishError.problems.map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
              </ul>
            </AlertDescription>
          )}
        </Alert>
      )}

      {(unanswered > 0 || gaps.length > 0 || notes.length > 0) && (
        <Alert>
          <AlertTitle>Check before publishing</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {unanswered > 0 && (
                <li>
                  {unanswered} {unanswered === 1 ? "question has" : "questions have"} no answer yet. Answering them
                  comes in a later step.
                </li>
              )}
              {gaps.length > 0 && (
                <li>
                  {gaps.length === 1 ? "Question" : "Questions"} {gaps.join(", ")} in the source may be missing.
                </li>
              )}
              {notes.map((source) => (
                <li key={source.sourceId}>
                  {source.sourceId}: {source.notes}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Children</CardTitle>
          <CardDescription>Who gets this quiz.</CardDescription>
        </CardHeader>
        <CardContent>
          <AssignmentsForm quiz={quiz} profiles={account.profiles} onSaved={reload} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Settings for this quiz</CardTitle>
          <CardDescription>Use your account settings, or choose something different for this quiz.</CardDescription>
        </CardHeader>
        <CardContent>
          <QuizSettingsForm quiz={quiz} accountSettings={account.settings} onSaved={reload} />
        </CardContent>
      </Card>

      <section className="flex flex-col gap-4" aria-labelledby="questions-heading">
        <h2 id="questions-heading" className="font-heading text-lg font-semibold">
          Questions and answers
        </h2>
        {quiz.contexts.map((context) => (
          <ContextPanel key={context.id} context={{ ...context, image: null }} />
        ))}
        {quiz.questions.map((question, index) => (
          <QuestionReview key={question.id} quiz={quiz} question={question} number={index + 1} onSaved={reload} />
        ))}
      </section>
    </main>
  );
}
