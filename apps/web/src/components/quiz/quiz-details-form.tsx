import {
  DURATION_MAX_MINUTES,
  type ParentQuiz,
  QUIZ_LEVEL_AGES,
  type QuizDetailsInput,
  type TimeLimit,
} from "@quizzie/contract";
import { type FormEvent, type ReactNode, useState } from "react";
import { SettingSelect } from "@/components/setting-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorText, saveQuizDetails } from "@/lib/api";
import { TIME_LIMIT_LABELS } from "@/lib/quiz-labels";
import { useConfirmEdit } from "./started-quiz-edits";

type Props = { quiz: ParentQuiz; onSaved: () => Promise<void> };

type Message = { kind: "saved" | "error"; text: string };
type AboutDraft = { title: string; duration: string; timeLimit: TimeLimit };
type AudienceDraft = { agesMin: string; agesMax: string; label: string; curriculum: string };

const TIME_LIMIT_HINTS: Record<TimeLimit, string> = {
  none: "Children see no timer.",
  not_enforced: "Children see a countdown and can keep going after it ends.",
  enforced: "The quiz is submitted automatically when time runs out.",
};

function optional(text: string): string | null {
  const trimmed = text.trim();
  return trimmed === "" ? null : trimmed;
}

function savedDetails(quiz: ParentQuiz): QuizDetailsInput {
  return { title: quiz.title, level: quiz.level, durationMinutes: quiz.durationMinutes, timeLimit: quiz.timeLimit };
}

function aboutDraftFrom(quiz: ParentQuiz): AboutDraft {
  return {
    title: quiz.title,
    duration: quiz.durationMinutes === null ? "" : String(quiz.durationMinutes),
    timeLimit: quiz.timeLimit,
  };
}

function aboutInput(draft: AboutDraft, quiz: ParentQuiz): QuizDetailsInput | string {
  const title = optional(draft.title);
  if (!title) return "Give the quiz a title.";
  const duration = optional(draft.duration);
  const durationMinutes = duration === null ? null : Number(duration);
  if (
    durationMinutes !== null &&
    !(Number.isInteger(durationMinutes) && durationMinutes >= 1 && durationMinutes <= DURATION_MAX_MINUTES)
  ) {
    return `Give the duration in whole minutes, from 1 to ${DURATION_MAX_MINUTES}.`;
  }
  const timeLimit = durationMinutes === null ? "none" : draft.timeLimit;
  return { ...savedDetails(quiz), title, durationMinutes, timeLimit };
}

function audienceDraftFrom(quiz: ParentQuiz): AudienceDraft {
  return {
    agesMin: quiz.level ? String(quiz.level.ages.min) : "",
    agesMax: quiz.level ? String(quiz.level.ages.max) : "",
    label: quiz.level?.label ?? "",
    curriculum: quiz.level?.curriculum ?? "",
  };
}

function audienceInput(draft: AudienceDraft, quiz: ParentQuiz): QuizDetailsInput | string {
  const min = optional(draft.agesMin);
  const max = optional(draft.agesMax);
  if ((min === null) !== (max === null)) return "Give both ages, or neither.";
  if (min === null || max === null) return { ...savedDetails(quiz), level: null };
  if (Number(min) > Number(max)) return "The first age can't be above the second.";
  return {
    ...savedDetails(quiz),
    level: {
      ages: { min: Number(min), max: Number(max) },
      label: optional(draft.label),
      curriculum: optional(draft.curriculum),
    },
  };
}

function useDetailsDraft<Draft>(
  { quiz, onSaved }: Props,
  draftFrom: (quiz: ParentQuiz) => Draft,
  toInput: (draft: Draft, quiz: ParentQuiz) => QuizDetailsInput | string,
) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(quiz));
  const [pending, setPending] = useState(false);
  const confirmEdit = useConfirmEdit();
  const [message, setMessage] = useState<Message | null>(null);
  const changed = JSON.stringify(draft) !== JSON.stringify(draftFrom(quiz));

  function update(change: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...change }));
    setMessage(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = toInput(draft, quiz);
    if (typeof input === "string") return setMessage({ kind: "error", text: input });
    if (!(await confirmEdit())) return;
    setPending(true);
    setMessage(null);
    try {
      const saved = await saveQuizDetails(quiz.quizId, input);
      setDraft(draftFrom(saved));
      await onSaved();
      setMessage({ kind: "saved", text: "Saved." });
    } catch (caught) {
      setMessage({ kind: "error", text: errorText(caught) });
    } finally {
      setPending(false);
    }
  }

  return { draft, update, submit, pending, message, changed };
}

function DetailsForm({
  form,
  children,
}: {
  form: {
    submit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
    pending: boolean;
    message: Message | null;
    changed: boolean;
  };
  children: ReactNode;
}) {
  return (
    <form onSubmit={(event) => void form.submit(event)} className="flex flex-col gap-4">
      {children}
      <div className="flex items-center gap-3">
        <Button type="submit" variant="outline" disabled={!form.changed || form.pending}>
          {form.pending ? "Saving…" : "Save"}
        </Button>
        {form.message && (
          <p
            role={form.message.kind === "error" ? "alert" : "status"}
            className={form.message.kind === "error" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
          >
            {form.message.text}
          </p>
        )}
      </div>
    </form>
  );
}

export function QuizAboutForm(props: Props) {
  const form = useDetailsDraft(props, aboutDraftFrom, aboutInput);
  const { draft, update } = form;
  const hasDuration = draft.duration.trim() !== "";

  return (
    <DetailsForm form={form}>
      <div className="flex flex-col gap-2">
        <Label htmlFor="quiz-title">Title</Label>
        <Input
          id="quiz-title"
          maxLength={200}
          value={draft.title}
          onChange={(event) => update({ title: event.target.value })}
          className="w-full sm:w-96"
          required
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="quiz-duration">
          Duration <span className="font-normal text-muted-foreground">(minutes, optional)</span>
        </Label>
        <Input
          id="quiz-duration"
          type="number"
          inputMode="numeric"
          min={1}
          max={DURATION_MAX_MINUTES}
          value={draft.duration}
          onChange={(event) => update({ duration: event.target.value })}
          className="w-24"
        />
      </div>
      <SettingSelect
        id="quiz-time-limit"
        label="Time limit"
        hint={hasDuration ? TIME_LIMIT_HINTS[draft.timeLimit] : "Give a duration to set a time limit."}
        labels={TIME_LIMIT_LABELS}
        value={hasDuration ? draft.timeLimit : "none"}
        onChange={(timeLimit) => update({ timeLimit })}
        className="w-full sm:w-96"
        disabled={!hasDuration}
      />
    </DetailsForm>
  );
}

export function QuizAudienceForm(props: Props) {
  const form = useDetailsDraft(props, audienceDraftFrom, audienceInput);
  const { draft, update } = form;

  const ageInput = (key: "agesMin" | "agesMax", label: string) => (
    <Input
      aria-label={label}
      type="number"
      inputMode="numeric"
      min={QUIZ_LEVEL_AGES.min}
      max={QUIZ_LEVEL_AGES.max}
      value={draft[key]}
      onChange={(event) => update({ [key]: event.target.value })}
      className="w-20"
    />
  );

  return (
    <DetailsForm form={form}>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">
          Ages <span className="font-normal text-muted-foreground">(optional)</span>
        </legend>
        <div className="flex items-center gap-2 text-sm">
          {ageInput("agesMin", "Youngest age")}
          <span>to</span>
          {ageInput("agesMax", "Oldest age")}
        </div>
        <p className="text-xs text-muted-foreground">Helps AI grade written answers at the right level.</p>
      </fieldset>
      <div className="flex flex-col gap-2">
        <Label htmlFor="quiz-level-label">
          Level <span className="font-normal text-muted-foreground">(optional, e.g. Year 7)</span>
        </Label>
        <Input
          id="quiz-level-label"
          value={draft.label}
          onChange={(event) => update({ label: event.target.value })}
          className="w-full sm:w-96"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="quiz-curriculum">
          Curriculum <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Input
          id="quiz-curriculum"
          value={draft.curriculum}
          onChange={(event) => update({ curriculum: event.target.value })}
          className="w-full sm:w-96"
        />
        <p className="text-xs text-muted-foreground">Level and curriculum are kept only when ages are given.</p>
      </div>
    </DetailsForm>
  );
}
