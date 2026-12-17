import { numberingGaps } from "@quizzie/contract";
import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { CircleAlertIcon, EllipsisIcon, EyeIcon, SendIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react";
import { useState } from "react";
import { AppHeader, CrumbLink, CrumbPage, PageBody, PageTitle } from "@/components/page-header";
import { DeleteQuizDialog } from "@/components/quiz/delete-quiz-dialog";
import { ContextCard, questionBlocks, usedByText } from "@/components/quiz/question-groups";
import { QuestionReview } from "@/components/quiz/question-review";
import { QuizChildren } from "@/components/quiz/quiz-children";
import { QuizAboutForm, QuizAudienceForm } from "@/components/quiz/quiz-details-form";
import { QuizSettingsForm } from "@/components/quiz/quiz-settings-form";
import { QuizStatusBadge } from "@/components/quiz/quiz-status-badge";
import { StartedQuizAlert, StartedQuizEdits } from "@/components/quiz/started-quiz-edits";
import { TabCount } from "@/components/tab-count";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiError, errorText, getQuiz, publishQuiz } from "@/lib/api";
import { levelText, timeLimitText, totalPointsText } from "@/lib/quiz-labels";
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

function PublishFirst({
  unanswered,
  publishing,
  onPublish,
  onShowQuestions,
}: {
  unanswered: number;
  publishing: boolean;
  onPublish: () => void;
  onShowQuestions: () => void;
}) {
  return (
    <div className="flex flex-col items-start gap-3 text-sm">
      {unanswered > 0 ? (
        <>
          <p>
            {unanswered} {unanswered === 1 ? "question still needs" : "questions still need"} an answer before you can
            publish.
          </p>
          <Button variant="outline" onClick={onShowQuestions}>
            Set the answers
          </Button>
        </>
      ) : (
        <Button onClick={onPublish} disabled={publishing}>
          <SendIcon />
          {publishing ? "Publishing…" : "Publish"}
        </Button>
      )}
    </div>
  );
}

function QuizReviewPage() {
  const quiz = Route.useLoaderData();
  const account = useAccount();
  const router = useRouter();
  const reload = () => router.invalidate();
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<{ message: string; problems: string[] } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [tab, setTab] = useState("questions");

  const gaps = numberingGaps(quiz.questions);
  const unanswered = quiz.questions.filter((q) => q.answerBasis === "none").length;
  const notes = quiz.sources.flatMap((source, index) =>
    source.notes
      ? [
          {
            sourceId: source.sourceId,
            text: quiz.sources.length > 1 ? `File ${index + 1}: ${source.notes}` : source.notes,
          },
        ]
      : [],
  );
  const level = levelText(quiz.level);
  const questionCount = `${quiz.questions.length} ${quiz.questions.length === 1 ? "question" : "questions"}`;

  async function publish() {
    setPublishing(true);
    setPublishError(null);
    try {
      await publishQuiz(quiz.quizId);
      await reload();
      setTab("children");
    } catch (caught) {
      setPublishError({ message: errorText(caught), problems: caught instanceof ApiError ? caught.problems : [] });
    } finally {
      setPublishing(false);
    }
  }

  return (
    <StartedQuizEdits notices={quiz.attemptsInProgress}>
      <AppHeader>
        <CrumbLink render={<Link to="/quizzes" />}>Quizzes</CrumbLink>
        <CrumbPage>{quiz.title}</CrumbPage>
      </AppHeader>
      <PageBody>
        <PageTitle
          title={quiz.title}
          badge={<QuizStatusBadge status={quiz.status} />}
          description={[
            level ?? "No age range set",
            questionCount,
            totalPointsText(quiz.questions),
            timeLimitText(quiz),
            `version ${quiz.quizVersion}`,
          ]
            .filter(Boolean)
            .join(" · ")}
          actions={
            <>
              {quiz.status === "draft" && (
                <Button onClick={() => void publish()} disabled={publishing}>
                  <SendIcon />
                  {publishing ? "Publishing…" : "Publish"}
                </Button>
              )}
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link to="/quizzes/$quizId/preview" params={{ quizId: quiz.quizId }} />}
              >
                <EyeIcon />
                Preview as a child
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="More actions" />}>
                  <EllipsisIcon />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-44">
                  <DropdownMenuItem variant="destructive" onClick={() => setDeleting(true)}>
                    <Trash2Icon />
                    Delete quiz
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          }
        />

        {account.isAppOwner && quiz.madeBy && (
          <p className="-mt-2 text-sm wrap-anywhere text-muted-foreground">
            Made by {quiz.madeBy.model} · prompt {quiz.madeBy.promptVersion}
          </p>
        )}

        <StartedQuizAlert notices={quiz.attemptsInProgress} />
        {publishError && (
          <Alert variant="destructive">
            <CircleAlertIcon />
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

        {(unanswered > 0 || gaps.length > 0 || notes.length > 0 || quiz.extractionNotes.length > 0) && (
          <Alert className="border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <TriangleAlertIcon />
            <AlertTitle>{quiz.status === "published" ? "Worth checking" : "Check before publishing"}</AlertTitle>
            <AlertDescription className="text-amber-900/90 dark:text-amber-200/90">
              <ul className="list-disc pl-4">
                {unanswered > 0 && (
                  <li>
                    {unanswered} {unanswered === 1 ? "question has" : "questions have"} no answer yet.
                  </li>
                )}
                {gaps.length > 0 && (
                  <li>
                    {gaps.length === 1 ? "Question" : "Questions"} {gaps.join(", ")} in the source may be missing.
                  </li>
                )}
                {quiz.extractionNotes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
                {notes.map((note) => (
                  <li key={note.sourceId}>{note.text}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        <Tabs value={tab} onValueChange={(value) => setTab(String(value))} className="gap-4">
          <TabsList
            variant="line"
            className="w-full justify-start overflow-x-auto [scrollbar-width:none] group-data-horizontal/tabs:h-11 sm:w-fit"
          >
            <TabsTrigger value="questions" className="gap-1 px-1 text-base sm:gap-1.5 sm:px-4">
              Questions <TabCount count={quiz.questions.length} />
            </TabsTrigger>
            <TabsTrigger value="children" className="gap-1 px-1 text-base sm:gap-1.5 sm:px-4">
              Children
              {account.profiles.length > 0 && (
                <TabCount count={quiz.assignedProfileIds.length} of={account.profiles.length} ofLabel="assigned" />
              )}
            </TabsTrigger>
            <TabsTrigger value="details" className="gap-1 px-1 text-base sm:gap-1.5 sm:px-4">
              Details
            </TabsTrigger>
          </TabsList>

          <TabsContent value="questions" className="flex flex-col gap-4">
            {questionBlocks(quiz.contexts, quiz.questions).map((block) =>
              block.kind === "group" ? (
                <section
                  key={block.context.id}
                  aria-label={`${block.context.title ?? "Shared passage"}, ${usedByText(block.usedBy)}`}
                  className="flex flex-col gap-3 rounded-xl border border-l-4 border-l-muted-foreground/50 bg-muted/20 p-2 sm:gap-4 sm:p-4"
                >
                  <ContextCard context={block.context} usedBy={block.usedBy} />
                  {block.items.map(({ question, number }) => (
                    <QuestionReview
                      key={question.id}
                      quiz={quiz}
                      question={question}
                      number={number}
                      grouped
                      onSaved={reload}
                    />
                  ))}
                </section>
              ) : (
                <QuestionReview
                  key={block.question.id}
                  quiz={quiz}
                  question={block.question}
                  number={block.number}
                  onSaved={reload}
                />
              ),
            )}
          </TabsContent>

          <TabsContent value="children">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg font-semibold">Who gets this quiz</CardTitle>
                <CardDescription>
                  {quiz.status === "published"
                    ? "Assign it to your children, and reassign it once they've finished."
                    : "Publish this quiz to assign it to your children."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {quiz.status === "published" ? (
                  <QuizChildren quiz={quiz} profiles={account.profiles} onChanged={reload} />
                ) : (
                  <PublishFirst
                    unanswered={unanswered}
                    publishing={publishing}
                    onPublish={() => void publish()}
                    onShowQuestions={() => setTab("questions")}
                  />
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="details" className="flex flex-col gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg font-semibold">About this quiz</CardTitle>
                <CardDescription>Changing these makes a new version of the quiz.</CardDescription>
              </CardHeader>
              <CardContent>
                <QuizAboutForm quiz={quiz} onSaved={reload} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-lg font-semibold">Audience</CardTitle>
                <CardDescription>Who this quiz is for. Changing these makes a new version of the quiz.</CardDescription>
              </CardHeader>
              <CardContent>
                <QuizAudienceForm quiz={quiz} onSaved={reload} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-lg font-semibold">Settings for this quiz</CardTitle>
                <CardDescription>
                  Use your account settings, or choose something different for this quiz.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <QuizSettingsForm quiz={quiz} accountSettings={account.settings} onSaved={reload} />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageBody>

      <DeleteQuizDialog quiz={quiz} open={deleting} onOpenChange={setDeleting} />
    </StartedQuizEdits>
  );
}
