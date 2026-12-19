import type { AnswerFreeView, ChildQuiz, InProgressAttempt, Marks, SubmittedAttemptResponse } from "@quizzie/contract";
import { createFileRoute, Link, notFound, redirect, useRouter } from "@tanstack/react-router";
import { ClockIcon, SendIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AttemptPicker } from "@/components/attempt-picker";
import { useQuizFocus } from "@/components/child-layout";
import { ChildMessage } from "@/components/child-shell";
import { AppHeader, CrumbLink, CrumbPage } from "@/components/page-header";
import type { DraftAnswer } from "@/components/quiz-player/question-view";
import { QuizRunner } from "@/components/quiz-player/quiz-runner";
import { QuizResult } from "@/components/quiz-result";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { DeviceSignedOutError, getChildQuiz, startQuiz, submitQuiz } from "@/lib/child-api";
import { scoreText } from "@/lib/quiz-labels";
import { forgetSavedAttempt, readSavedAttempt, saveAttempt } from "@/lib/saved-attempt";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/child/quizzes/$quizId")({
  loader: async ({ params }) => {
    try {
      return await getChildQuiz(params.quizId);
    } catch (error) {
      if (error instanceof DeviceSignedOutError) throw redirect({ to: "/child" });
      if (error instanceof ApiError && error.code === "not_found") throw notFound();
      throw error;
    }
  },
  notFoundComponent: () => (
    <>
      <AppHeader>
        <CrumbPage>Quiz</CrumbPage>
      </AppHeader>
      <ChildMessage title="This quiz isn't here">
        <p>It may have been taken off your list.</p>
      </ChildMessage>
    </>
  ),
  component: ChildQuizPage,
});

function QuizHeader({ title, done }: { title: string; done: boolean }) {
  return (
    <AppHeader>
      <CrumbLink render={<Link to={done ? "/child/done" : "/child"} />}>{done ? "Done" : "To do"}</CrumbLink>
      <CrumbPage>{title}</CrumbPage>
    </AppHeader>
  );
}

function ChildQuizPage() {
  const loaded = Route.useLoaderData();
  const { quizId } = Route.useParams();
  const router = useRouter();
  const [submitted, setSubmitted] = useState<{ response: SubmittedAttemptResponse; timedOut: boolean } | null>(null);
  const shownAttempt = loaded.attempt?.status === "submitted" ? loaded.attempt : submitted?.response.attempt;
  const aiMarking = shownAttempt?.marks?.aiMarking ?? false;

  useEffect(() => {
    if (!aiMarking) return;
    const timer = setInterval(() => {
      void router.invalidate({ filter: (match) => match.routeId === Route.id });
    }, AI_CHECK_MS);
    return () => clearInterval(timer);
  }, [aiMarking, router]);

  if (loaded.attempt?.status === "submitted" && loaded.result) {
    return (
      <ResultScreen
        title={loaded.view.title}
        response={{ ...loaded, attempt: loaded.attempt, result: loaded.result }}
        timedOut={submitted?.timedOut ?? false}
      />
    );
  }
  if (submitted) return <ResultScreen title={loaded.view.title} {...submitted} />;
  return (
    <TakeQuiz
      key={loaded.attempt?.attemptId ?? "new"}
      quizId={quizId}
      loaded={loaded}
      onSubmitted={(response, timedOut) => {
        setSubmitted({ response, timedOut });
        void router.invalidate({ filter: (match) => match.routeId === "/child" });
      }}
    />
  );
}

type TakeProps = {
  quizId: string;
  loaded: ChildQuiz;
  onSubmitted: (response: SubmittedAttemptResponse, timedOut: boolean) => void;
};

function TakeQuiz({ quizId, loaded, onSubmitted }: TakeProps) {
  const router = useRouter();
  const focusOnQuiz = useQuizFocus();
  useEffect(() => () => focusOnQuiz(false), [focusOnQuiz]);
  const [view, setView] = useState<AnswerFreeView>(loaded.view);
  const [attempt, setAttempt] = useState<InProgressAttempt | null>(
    loaded.attempt?.status === "in_progress" ? loaded.attempt : null,
  );
  const [saved] = useState(() => (attempt ? readSavedAttempt(attempt.attemptId) : null));
  const [startedAt, setStartedAt] = useState(saved?.startedAt ?? attempt?.startedAt ?? null);
  const [answers, setAnswers] = useState<Record<string, DraftAnswer | null>>(saved?.answers ?? {});
  const [problem, setProblem] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const deadline = startedAt && view.timeLimit ? Date.parse(startedAt) + view.timeLimit.minutes * 60_000 : null;
  const now = useNow(deadline !== null);
  const timeUp = deadline !== null && now >= deadline;

  const submit = useCallback(
    async (timedOut: boolean) => {
      if (!attempt || submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      setProblem(null);
      try {
        const entries = view.questions.map((q) => ({ questionId: q.id, answer: answers[q.id] ?? null }));
        const result = await submitQuiz(quizId, { answers: entries });
        forgetSavedAttempt(attempt.attemptId);
        onSubmitted(result, timedOut);
      } catch (error) {
        if (error instanceof DeviceSignedOutError) {
          await router.navigate({ to: "/child" });
          return;
        }
        setProblem("Your answers didn't send. Check you're online, then try again.");
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [attempt, answers, view.questions, quizId, onSubmitted, router],
  );

  useEffect(() => {
    if (timeUp && view.timeLimit?.enforced && attempt && !submittingRef.current) void submit(true);
  }, [timeUp, view.timeLimit, attempt, submit]);

  const start = async () => {
    const started = await startAttempt();
    if (started) focusOnQuiz(true);
    return started;
  };

  const startAttempt = async () => {
    if (attempt) return true;
    setProblem(null);
    try {
      const started = await startQuiz(quizId);
      const beganAt = new Date().toISOString();
      setView(started.view);
      setAttempt(started.attempt);
      setStartedAt(beganAt);
      saveAttempt(started.attempt.attemptId, { startedAt: beganAt, answers: {} });
      return true;
    } catch (error) {
      if (error instanceof DeviceSignedOutError) await router.navigate({ to: "/child" });
      else if (error instanceof ApiError && error.code === "already_submitted") await router.invalidate();
      else setProblem("The quiz didn't start. Check you're online, then try again.");
      return false;
    }
  };

  const changeAnswer = (questionId: string, answer: DraftAnswer | null) => {
    setAnswers((current) => {
      const next = { ...current, [questionId]: answer };
      if (attempt && startedAt) saveAttempt(attempt.attemptId, { startedAt, answers: next });
      return next;
    });
  };

  const problemAlert = problem && (
    <Alert variant="destructive">
      <AlertDescription>{problem}</AlertDescription>
    </Alert>
  );

  return (
    <>
      <QuizHeader title={view.title} done={false} />
      <div className="flex h-[calc(100dvh-3.5rem)] flex-col">
        <QuizRunner
          view={view}
          answers={answers}
          onAnswerChange={changeAnswer}
          start={{ label: attempt ? "Carry on" : "Start", onStart: start, problem: problemAlert }}
          status={
            deadline !== null && <TimeLeft msLeft={deadline - now} enforced={view.timeLimit?.enforced ?? false} />
          }
          finish={
            <>
              {problemAlert}
              <p className="text-muted-foreground">Once you submit, you can't change your answers.</p>
              <Button
                className="h-12 self-start px-6 text-base"
                disabled={submitting}
                onClick={() => void submit(false)}
              >
                <SendIcon />
                {submitting ? "Sending…" : "Submit"}
              </Button>
            </>
          }
        />
      </div>
    </>
  );
}

function useNow(ticking: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ticking) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [ticking]);
  return now;
}

function clockText(ms: number): string {
  const seconds = Math.floor(Math.abs(ms) / 1000);
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

function TimeLeft({ msLeft, enforced }: { msLeft: number; enforced: boolean }) {
  const over = msLeft <= 0;
  const text = over ? (enforced ? "Time's up" : `${clockText(msLeft)} over time`) : `${clockText(msLeft)} left`;
  return (
    <span
      className={cn(
        "flex items-center gap-1 text-sm tabular-nums text-muted-foreground",
        msLeft < 60_000 && "font-medium text-destructive",
      )}
    >
      <ClockIcon className="size-3.5" />
      {text}
    </span>
  );
}

type ResultProps = { title: string; response: SubmittedAttemptResponse; timedOut: boolean };

function ResultScreen({ title, response, timedOut }: ResultProps) {
  const latest = { attempt: response.attempt, result: response.result };
  const all = [latest, ...response.earlier];
  const [shownId, setShownId] = useState(latest.attempt.attemptId);
  const shown = all.find((entry) => entry.attempt.attemptId === shownId) ?? latest;
  const canPick = response.earlier.length > 0 && latest.attempt.marks !== null;
  return (
    <>
      <QuizHeader title={title} done />
      {canPick && (
        <div className="mx-auto flex w-full max-w-2xl flex-col px-4 pt-6 sm:flex-row sm:justify-end sm:px-6">
          <AttemptPicker
            options={all.map(({ attempt }) => ({ ...attempt, status: childAttemptStatus(attempt.marks) }))}
            shownId={shown.attempt.attemptId}
            timeZone={response.timeZone}
            onPick={setShownId}
          />
        </div>
      )}
      <QuizResult marks={shown.attempt.marks} result={shown.result} timedOut={timedOut && shown === latest} />
    </>
  );
}

const AI_CHECK_MS = 3000;

function childAttemptStatus(marks: Marks | null): string {
  if (marks?.aiMarking) return "Being marked";
  if (!marks || marks.score === null) return "Waiting to be marked";
  return scoreText(marks);
}
