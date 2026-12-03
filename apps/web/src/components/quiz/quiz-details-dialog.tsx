import { type ParentQuiz, QUIZ_LEVEL_AGES } from "@quizzie/contract";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorText, saveQuizDetails } from "@/lib/api";

type Props = { quiz: ParentQuiz; onSaved: () => Promise<void> };

function optional(value: FormDataEntryValue | null): string | null {
  const text = String(value ?? "").trim();
  return text === "" ? null : text;
}

export function QuizDetailsDialog({ quiz, onSaved }: Props) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = optional(form.get("title"));
    const min = optional(form.get("agesMin"));
    const max = optional(form.get("agesMax"));
    if (!title) return setError("Give the quiz a title.");
    if ((min === null) !== (max === null)) return setError("Give both ages, or neither.");
    const level =
      min !== null && max !== null
        ? {
            ages: { min: Number(min), max: Number(max) },
            label: optional(form.get("label")),
            curriculum: optional(form.get("curriculum")),
          }
        : null;
    if (level && level.ages.min > level.ages.max) return setError("The first age can't be above the second.");
    setPending(true);
    setError(null);
    try {
      await saveQuizDetails(quiz.quizId, { title, level });
      await onSaved();
      setOpen(false);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  const ageInput = (name: string, label: string, value: number | undefined) => (
    <Input
      name={name}
      aria-label={label}
      type="number"
      min={QUIZ_LEVEL_AGES.min}
      max={QUIZ_LEVEL_AGES.max}
      defaultValue={value ?? ""}
      className="w-20"
    />
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setError(null);
      }}
    >
      <DialogTrigger render={<Button variant="outline" size="sm" />}>Edit details</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Quiz details</DialogTitle>
            <DialogDescription>
              Who the quiz is for helps AI grade written answers at the right level.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="quiz-title">Title</Label>
            <Input id="quiz-title" name="title" maxLength={200} defaultValue={quiz.title} required />
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">
              Ages <span className="font-normal text-muted-foreground">(optional)</span>
            </legend>
            <div className="flex items-center gap-2 text-sm">
              {ageInput("agesMin", "Youngest age", quiz.level?.ages.min)}
              <span>to</span>
              {ageInput("agesMax", "Oldest age", quiz.level?.ages.max)}
            </div>
          </fieldset>
          <div className="flex flex-col gap-2">
            <Label htmlFor="quiz-level-label">
              Level <span className="font-normal text-muted-foreground">(optional, e.g. Year 7)</span>
            </Label>
            <Input id="quiz-level-label" name="label" defaultValue={quiz.level?.label ?? ""} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="quiz-curriculum">
              Curriculum <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input id="quiz-curriculum" name="curriculum" defaultValue={quiz.level?.curriculum ?? ""} />
          </div>
          <p className="text-xs text-muted-foreground">Level and curriculum are kept only when ages are given.</p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
