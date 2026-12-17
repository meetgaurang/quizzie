import type { AnswerFreeView, ViewContext, ViewQuestion } from "@quizzie/contract";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  FlagIcon,
  LayoutGridIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { isComplete } from "./answer-status";
import { type DraftAnswer, QuestionView } from "./question-view";
import { QuizHeading } from "./quiz-heading";
import { QuizImageView } from "./shared";

type Props = {
  view: AnswerFreeView;
  answers: Record<string, DraftAnswer | null>;
  onAnswerChange: (questionId: string, answer: DraftAnswer | null) => void;
  finish: ReactNode;
  start?: { label: string; onStart: () => Promise<boolean>; problem?: ReactNode };
  status?: ReactNode;
};

const START = -1;

type Pane = "question" | "passage";

function useSideBySide(): [(node: HTMLElement | null) => void, boolean] {
  const [probe, setProbe] = useState<HTMLElement | null>(null);
  const [sideBySide, setSideBySide] = useState(false);
  useEffect(() => {
    if (!probe?.parentElement) return;
    const update = () => setSideBySide(getComputedStyle(probe).display !== "none");
    update();
    const observer = new ResizeObserver(update);
    observer.observe(probe.parentElement);
    return () => observer.disconnect();
  }, [probe]);
  return [setProbe, sideBySide];
}

export function QuizRunner({ view, answers, onAnswerChange, finish, start, status }: Props) {
  const total = view.questions.length;
  const [step, setStep] = useState(START);
  const [pane, setPane] = useState<Pane>("question");
  const [flagged, setFlagged] = useState<ReadonlySet<string>>(new Set());
  const [passageHidden, setPassageHidden] = useState(false);
  const [probeRef, sideBySide] = useSideBySide();

  const opensOnPassage = (index: number) => {
    const contextId = view.questions[index]?.contextId;
    return contextId != null && view.questions[index - 1]?.contextId !== contextId;
  };
  const goTo = (index: number) => {
    setStep(index);
    setPane(opensOnPassage(index) ? "passage" : "question");
  };

  if (step === START) {
    return (
      <StartScreen
        view={view}
        label={start?.label ?? "Start"}
        problem={start?.problem}
        onStart={async () => {
          if (!start || (await start.onStart())) goTo(0);
        }}
      />
    );
  }

  const reviewing = step === total;
  const question = reviewing ? null : view.questions[step];
  const answered = new Set(view.questions.filter((q) => isComplete(q, answers[q.id] ?? null)).map((q) => q.id));
  const onPassage = !sideBySide && pane === "passage" && question?.contextId != null;
  const canGoBackToPassage = !sideBySide && pane === "question" && opensOnPassage(step);
  const next = () => (onPassage ? setPane("question") : goTo(step + 1));
  const back = () => {
    if (canGoBackToPassage) return setPane("passage");
    setStep(step - 1);
    setPane("question");
  };
  const toggleFlag = (id: string) =>
    setFlagged((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <div className="@container flex min-h-0 flex-1 flex-col">
      <span ref={probeRef} aria-hidden className="hidden @3xl:block" />
      <div className="border-b">
        <div className="flex items-center gap-3 px-3 py-2 sm:px-4">
          <QuestionGrid questions={view.questions} current={step} answered={answered} flagged={flagged} onGoTo={goTo} />
          <div className="flex flex-1 flex-col items-center @md:flex-row @md:justify-center @md:gap-3">
            <p className="text-center font-medium" aria-live="polite">
              {question ? `Question ${step + 1} of ${total}` : "Check your answers"}
            </p>
            {status}
          </div>
          {question ? (
            <Button
              variant="outline"
              className={cn(
                "size-11",
                flagged.has(question.id) &&
                  "border-amber-300 bg-amber-100 text-amber-800 hover:bg-amber-100 hover:text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300",
              )}
              aria-pressed={flagged.has(question.id)}
              aria-label="Flag this question to come back to"
              onClick={() => toggleFlag(question.id)}
            >
              <FlagIcon className={cn(flagged.has(question.id) && "fill-current")} />
            </Button>
          ) : (
            <span className="size-11" />
          )}
        </div>
        <div className="h-1 bg-muted">
          <div className="h-1 bg-primary transition-[width]" style={{ width: `${((step + 1) / total) * 100}%` }} />
        </div>
      </div>

      {question ? (
        <QuestionStep
          key={question.id}
          question={question}
          context={view.contexts.find((context) => context.id === question.contextId) ?? null}
          showPoints={view.showQuestionPoints}
          answer={answers[question.id] ?? null}
          onChange={(answer) => onAnswerChange(question.id, answer)}
          pane={pane}
          onPaneChange={setPane}
          passageHidden={passageHidden}
          onPassageHiddenChange={setPassageHidden}
        />
      ) : (
        <ReviewScreen questions={view.questions} answered={answered} flagged={flagged} onGoTo={goTo} finish={finish} />
      )}

      <footer className="flex items-center gap-3 border-t bg-background px-3 py-3 sm:px-4">
        {step > 0 || canGoBackToPassage ? (
          <Button variant="outline" className="h-11 flex-1 text-base @md:w-32 @md:flex-none" onClick={back}>
            <ArrowLeftIcon />
            Back
          </Button>
        ) : (
          <span className="flex-1 @md:w-32 @md:flex-none" />
        )}
        <span className="hidden flex-1 @md:block" />
        {!reviewing && (
          <Button className="h-11 flex-[2] text-base @md:w-40 @md:flex-none" onClick={next}>
            {step === total - 1 && !onPassage ? "Review" : "Next"}
            <ArrowRightIcon />
          </Button>
        )}
      </footer>
    </div>
  );
}

type StartProps = { view: AnswerFreeView; label: string; problem: ReactNode; onStart: () => Promise<void> };

function StartScreen({ view, label, problem, onStart }: StartProps) {
  const [starting, setStarting] = useState(false);
  const begin = async () => {
    setStarting(true);
    try {
      await onStart();
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="flex flex-1 items-center justify-center overflow-y-auto p-6">
      <div className="flex max-w-md flex-col items-center gap-8 text-center">
        <QuizHeading view={view} />
        {view.timeLimit?.enforced && (
          <p className="text-muted-foreground">When the time runs out, your answers are sent for you.</p>
        )}
        {problem}
        <Button className="h-12 w-full max-w-60 text-base" disabled={starting} onClick={begin}>
          {label}
          <ArrowRightIcon />
        </Button>
      </div>
    </div>
  );
}

type GridProps = {
  questions: ViewQuestion[];
  current: number;
  answered: ReadonlySet<string>;
  flagged: ReadonlySet<string>;
  onGoTo: (step: number) => void;
};

function QuestionGrid({ questions, current, answered, flagged, onGoTo }: GridProps) {
  const [open, setOpen] = useState(false);
  const goTo = (step: number) => {
    onGoTo(step);
    setOpen(false);
  };
  const left = questions.length - answered.size;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="outline" className="size-11" aria-label="All questions" onClick={() => setOpen(true)}>
        <LayoutGridIcon />
      </Button>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>All questions</DialogTitle>
          <DialogDescription>
            {answered.size} answered{left > 0 && `, ${left} to go`}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-5 gap-2">
          {questions.map((question, index) => {
            const isAnswered = answered.has(question.id);
            const isFlagged = flagged.has(question.id);
            const status = [isAnswered ? "answered" : "not answered", isFlagged && "flagged"].filter(Boolean);
            return (
              <Button
                key={question.id}
                variant={isAnswered ? "default" : "outline"}
                className={cn(
                  "relative h-11 text-base",
                  index === current && "ring-2 ring-primary ring-offset-2 ring-offset-background",
                )}
                aria-label={`Question ${index + 1}, ${status.join(", ")}`}
                aria-current={index === current ? "step" : undefined}
                onClick={() => goTo(index)}
              >
                {index + 1}
                {isFlagged && <FlagIcon className="absolute top-1 right-1 size-3! fill-amber-500 text-amber-500" />}
              </Button>
            );
          })}
        </div>
        <Button variant="outline" className="h-11 text-base" onClick={() => goTo(questions.length)}>
          Check your answers
        </Button>
      </DialogContent>
    </Dialog>
  );
}

type StepProps = {
  question: ViewQuestion;
  context: ViewContext | null;
  showPoints: boolean;
  answer: DraftAnswer | null;
  onChange: (answer: DraftAnswer | null) => void;
  pane: Pane;
  onPaneChange: (pane: Pane) => void;
  passageHidden: boolean;
  onPassageHiddenChange: (hidden: boolean) => void;
};

function QuestionStep({
  question,
  context,
  showPoints,
  answer,
  onChange,
  pane,
  onPaneChange,
  passageHidden,
  onPassageHiddenChange,
}: StepProps) {
  const questionView = <QuestionView question={question} showPoints={showPoints} answer={answer} onChange={onChange} />;

  if (!context) {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6">{questionView}</div>
      </div>
    );
  }

  const passageName = context.text ? "Passage" : "Picture";
  return (
    <>
      <Tabs value={pane} onValueChange={(value) => onPaneChange(value as Pane)} className="px-3 pt-3 @3xl:hidden">
        <TabsList className="w-full group-data-horizontal/tabs:h-11">
          <TabsTrigger value="passage" className="text-base">
            {passageName}
          </TabsTrigger>
          <TabsTrigger value="question" className="text-base">
            Question
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <div
        key={pane}
        className={cn(
          "min-h-0 flex-1 overflow-y-auto @3xl:grid @3xl:overflow-hidden",
          passageHidden ? "@3xl:grid-cols-1" : "@3xl:grid-cols-2",
        )}
      >
        <section
          aria-label={context.title ?? passageName}
          className={cn(
            "flex flex-col gap-3 px-4 py-5 @3xl:overflow-y-auto @3xl:border-r @3xl:bg-muted/40 @3xl:px-6",
            pane === "question" && "@max-3xl:hidden",
            passageHidden && "@3xl:hidden",
          )}
        >
          <div className="flex items-start justify-between gap-3">
            {context.title && <h2 className="text-lg font-semibold">{context.title}</h2>}
            <Button
              variant="ghost"
              className="ml-auto hidden h-9 text-muted-foreground @3xl:inline-flex"
              onClick={() => onPassageHiddenChange(true)}
            >
              <PanelLeftCloseIcon />
              Hide
            </Button>
          </div>
          {context.text && <p className="whitespace-pre-line text-base leading-relaxed">{context.text}</p>}
          {context.image && <QuizImageView image={context.image} className="w-full max-w-lg" />}
        </section>
        <section
          className={cn(
            "flex flex-col gap-4 px-4 py-5 @3xl:overflow-y-auto @3xl:px-6",
            pane === "passage" && "@max-3xl:hidden",
          )}
        >
          {passageHidden && (
            <Button
              variant="outline"
              className="hidden h-9 self-start @3xl:inline-flex"
              onClick={() => onPassageHiddenChange(false)}
            >
              <PanelLeftOpenIcon />
              Show the {passageName.toLowerCase()}
            </Button>
          )}
          <div className={cn(passageHidden && "@3xl:mx-auto @3xl:w-full @3xl:max-w-2xl")}>{questionView}</div>
        </section>
      </div>
    </>
  );
}

type ReviewProps = {
  questions: ViewQuestion[];
  answered: ReadonlySet<string>;
  flagged: ReadonlySet<string>;
  onGoTo: (step: number) => void;
  finish: ReactNode;
};

function ReviewScreen({ questions, answered, flagged, onGoTo, finish }: ReviewProps) {
  const numbered = questions.map((question, index) => ({ id: question.id, index }));
  const notFinished = numbered.filter((q) => !answered.has(q.id));
  const flaggedOnes = numbered.filter((q) => flagged.has(q.id));

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-6 sm:px-6">
        <p className="text-lg">
          You've answered {answered.size} of {questions.length} questions.
        </p>
        {notFinished.length > 0 && <ReviewList title="Not finished" items={notFinished} onGoTo={onGoTo} />}
        {flaggedOnes.length > 0 && <ReviewList title="Flagged to come back to" items={flaggedOnes} onGoTo={onGoTo} />}
        {finish}
      </div>
    </div>
  );
}

function ReviewList({
  title,
  items,
  onGoTo,
}: {
  title: string;
  items: { id: string; index: number }[];
  onGoTo: (step: number) => void;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-medium">{title}</h2>
      <div className="flex flex-wrap gap-2">
        {items.map((item) => (
          <Button key={item.id} variant="outline" className="h-11 px-4 text-base" onClick={() => onGoTo(item.index)}>
            Question {item.index + 1}
          </Button>
        ))}
      </div>
    </section>
  );
}
