import { type ParentQuiz, QUIZ_LEVEL_AGES, type QuizDetailsInput } from "@quizzie/contract";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorText, saveQuizDetails } from "@/lib/api";

type Props = { quiz: ParentQuiz; onSaved: () => Promise<void> };

type Draft = { title: string; agesMin: string; agesMax: string; label: string; curriculum: string };

function draftFrom(quiz: ParentQuiz): Draft {
  return {
    title: quiz.title,
    agesMin: quiz.level ? String(quiz.level.ages.min) : "",
    agesMax: quiz.level ? String(quiz.level.ages.max) : "",
    label: quiz.level?.label ?? "",
    curriculum: quiz.level?.curriculum ?? "",
  };
}

function optional(text: string): string | null {
  const trimmed = text.trim();
  return trimmed === "" ? null : trimmed;
}

function toInput(draft: Draft): QuizDetailsInput | string {
  const title = optional(draft.title);
  const min = optional(draft.agesMin);
  const max = optional(draft.agesMax);
  if (!title) return "Give the quiz a title.";
  if ((min === null) !== (max === null)) return "Give both ages, or neither.";
  if (min === null || max === null) return { title, level: null };
  if (Number(min) > Number(max)) return "The first age can't be above the second.";
  return {
    title,
    level: {
      ages: { min: Number(min), max: Number(max) },
      label: optional(draft.label),
      curriculum: optional(draft.curriculum),
    },
  };
}

export function QuizDetailsForm({ quiz, onSaved }: Props) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(quiz));
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ kind: "saved" | "error"; text: string } | null>(null);
  const changed = JSON.stringify(draft) !== JSON.stringify(draftFrom(quiz));

  function update(change: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...change }));
    setMessage(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = toInput(draft);
    if (typeof input === "string") return setMessage({ kind: "error", text: input });
    setPending(true);
    setMessage(null);
    try {
      const saved = await saveQuizDetails(quiz.quizId, input);
      setDraft(draftFrom(saved));
      await onSaved();
      setMessage({ kind: "saved", text: "Details saved." });
    } catch (caught) {
      setMessage({ kind: "error", text: errorText(caught) });
    } finally {
      setPending(false);
    }
  }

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
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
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
      <div className="flex items-center gap-3">
        <Button type="submit" variant="outline" disabled={!changed || pending}>
          {pending ? "Saving…" : "Save details"}
        </Button>
        {message && (
          <p
            role={message.kind === "error" ? "alert" : "status"}
            className={message.kind === "error" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
          >
            {message.text}
          </p>
        )}
      </div>
    </form>
  );
}
