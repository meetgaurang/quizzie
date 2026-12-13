import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useState } from "react";
import { AppHeader, CrumbLink, CrumbPage } from "@/components/page-header";
import type { DraftAnswer } from "@/components/quiz-player/question-view";
import { QuizRunner } from "@/components/quiz-player/quiz-runner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ApiError, getQuizPreview } from "@/lib/api";

export const Route = createFileRoute("/_app/quizzes/$quizId/preview")({
  loader: async ({ params }) => {
    try {
      return await getQuizPreview(params.quizId);
    } catch (error) {
      if (error instanceof ApiError && error.code === "not_found") throw notFound();
      throw error;
    }
  },
  component: PreviewPage,
});

function PreviewPage() {
  const view = Route.useLoaderData();
  const [answers, setAnswers] = useState<Record<string, DraftAnswer | null>>({});

  return (
    <>
      <AppHeader>
        <CrumbLink render={<Link to="/quizzes" />}>Quizzes</CrumbLink>
        <CrumbLink render={<Link to="/quizzes/$quizId" params={{ quizId: view.quizId }} />}>{view.title}</CrumbLink>
        <CrumbPage>Preview</CrumbPage>
      </AppHeader>
      <div className="flex h-[calc(100dvh-3.5rem)] flex-col">
        <QuizRunner
          view={view}
          answers={answers}
          onAnswerChange={(questionId, answer) => setAnswers((current) => ({ ...current, [questionId]: answer }))}
          finish={
            <>
              <Alert>
                <AlertDescription>
                  This is a preview, so answers aren't saved or marked. A child would submit the quiz here.
                </AlertDescription>
              </Alert>
              <Button
                variant="outline"
                nativeButton={false}
                className="h-11 self-start px-4 text-base"
                render={<Link to="/quizzes/$quizId" params={{ quizId: view.quizId }} />}
              >
                Back to the quiz
              </Button>
            </>
          }
        />
      </div>
    </>
  );
}
