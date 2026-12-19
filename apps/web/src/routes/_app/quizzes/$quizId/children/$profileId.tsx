import type { ParentAttempt } from "@quizzie/contract";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AttemptPicker } from "@/components/attempt-picker";
import { ChildAvatar } from "@/components/child-avatar";
import { AppHeader, CrumbLink, CrumbPage, PageBody } from "@/components/page-header";
import { AttemptResults } from "@/components/quiz/attempt-results";
import { Button } from "@/components/ui/button";
import { ApiError, getChildResults, getQuiz } from "@/lib/api";
import { scoreText, toMarkText, whenText } from "@/lib/quiz-labels";
import { useAccount } from "@/lib/use-account";

export const Route = createFileRoute("/_app/quizzes/$quizId/children/$profileId")({
  loader: async ({ params }) => {
    try {
      const [quiz, attempts] = await Promise.all([
        getQuiz(params.quizId),
        getChildResults(params.quizId, params.profileId),
      ]);
      return { quiz, attempts };
    } catch (error) {
      if (error instanceof ApiError && error.code === "not_found") throw notFound();
      if (error instanceof ApiError && error.code === "unknown_profile") throw notFound();
      throw error;
    }
  },
  component: ChildResultsPage,
});

function ChildResultsPage() {
  const loaded = Route.useLoaderData();
  const { profileId } = Route.useParams();
  const account = useAccount();
  const profile = account.profiles.find((candidate) => candidate.profileId === profileId);
  const [attempts, setAttempts] = useState(loaded.attempts);
  const [shownId, setShownId] = useState(loaded.attempts[0]?.attemptId);
  const shown = attempts.find((attempt) => attempt.attemptId === shownId) ?? attempts[0];
  const name = profile?.name ?? "This child";
  const { quiz } = loaded;
  const aiMarking = attempts.some((attempt) => attempt.marks.aiMarking);

  useEffect(() => {
    if (!aiMarking) return;
    const timer = setInterval(() => {
      getChildResults(quiz.quizId, profileId).then(setAttempts, () => undefined);
    }, AI_CHECK_MS);
    return () => clearInterval(timer);
  }, [aiMarking, quiz.quizId, profileId]);

  return (
    <>
      <AppHeader>
        <CrumbLink render={<Link to="/quizzes" />}>Quizzes</CrumbLink>
        <CrumbLink render={<Link to="/quizzes/$quizId" params={{ quizId: quiz.quizId }} />}>{quiz.title}</CrumbLink>
        <CrumbPage>{name}</CrumbPage>
      </AppHeader>
      <PageBody>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            {profile && <ChildAvatar name={profile.name} color={profile.avatarColor} />}
            <div className="min-w-0">
              <h1 className="font-heading text-2xl font-semibold">{name}'s results</h1>
              <p className="truncate text-muted-foreground">{quiz.title}</p>
            </div>
          </div>
          {shown && attempts.length > 1 && (
            <AttemptPicker
              options={attempts.map((attempt) => ({ ...attempt, status: attemptStatus(attempt) }))}
              shownId={shown.attemptId}
              timeZone={account.timeZone}
              onPick={setShownId}
            />
          )}
        </div>
        {shown ? (
          <>
            <AttemptSummary attempt={shown} timeZone={account.timeZone} />
            <AttemptResults quizId={quiz.quizId} childName={name} attempt={shown} onMarked={setAttempts} />
          </>
        ) : (
          <div className="flex flex-col items-start gap-3 rounded-xl border bg-card p-4">
            <p>{name} hasn't finished this quiz yet.</p>
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link to="/quizzes/$quizId" params={{ quizId: quiz.quizId }} />}
            >
              Back to the quiz
            </Button>
          </div>
        )}
      </PageBody>
    </>
  );
}

const AI_CHECK_MS = 3000;

function attemptStatus(attempt: ParentAttempt): string {
  if (attempt.marks.aiMarking) return "Being marked by AI";
  if (attempt.toMark > 0) return `${attempt.toMark} to mark`;
  if (attempt.marks.score === null) return "Waiting to be marked";
  return scoreText(attempt.marks);
}

function AttemptSummary({ attempt, timeZone }: { attempt: ParentAttempt; timeZone: string | null }) {
  const when = whenText(attempt.submittedAt, timeZone);
  const day = when.relative ? when.day.toLowerCase() : `on ${when.day}`;
  const { marks } = attempt;
  return (
    <section className="flex flex-col gap-1 rounded-xl border bg-card p-4">
      <p className="text-sm text-muted-foreground">
        Finished {day} at {when.time}
      </p>
      <p className="font-heading text-2xl font-semibold">
        {marks.aiMarking ? "Being marked by AI…" : marks.score === null ? "Waiting to be marked" : scoreText(marks)}
      </p>
      {attempt.toMark > 0 && <p className="font-medium text-primary">{toMarkText(attempt.toMark)}</p>}
    </section>
  );
}
