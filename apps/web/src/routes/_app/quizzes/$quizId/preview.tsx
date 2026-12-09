import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useState } from "react";
import { AppHeader, CrumbLink, CrumbPage, PageBody } from "@/components/page-header";
import { type DraftAnswer, QuestionView } from "@/components/quiz-player/question-view";
import { QuizHeading } from "@/components/quiz-player/quiz-heading";
import { ContextPanel } from "@/components/quiz-player/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
  const shownContexts = new Set<string>();

  return (
    <>
      <AppHeader>
        <CrumbLink render={<Link to="/quizzes" />}>Quizzes</CrumbLink>
        <CrumbLink render={<Link to="/quizzes/$quizId" params={{ quizId: view.quizId }} />}>{view.title}</CrumbLink>
        <CrumbPage>Preview</CrumbPage>
      </AppHeader>
      <PageBody>
        <Link
          to="/quizzes/$quizId"
          params={{ quizId: view.quizId }}
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ← Back to the quiz
        </Link>
        <Alert>
          <AlertDescription>
            This is what a child sees. Answers aren't saved or marked here; taking quizzes comes in the next step.
          </AlertDescription>
        </Alert>
        <QuizHeading view={view} />
        {view.questions.map((question, index) => {
          const context = view.contexts.find((c) => c.id === question.contextId);
          const showContext = context && !shownContexts.has(context.id);
          if (context) shownContexts.add(context.id);
          return (
            <div key={question.id} className="flex flex-col gap-3">
              {showContext && <ContextPanel context={context} />}
              <QuestionView
                question={question}
                number={index + 1}
                showPoints={view.showQuestionPoints}
                answer={answers[question.id] ?? null}
                onChange={(answer) => setAnswers((current) => ({ ...current, [question.id]: answer }))}
              />
            </div>
          );
        })}
      </PageBody>
    </>
  );
}
