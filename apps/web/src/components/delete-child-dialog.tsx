import type { ChildProfile, ProfileRemoval } from "@quizzie/contract";
import { type ReactElement, type ReactNode, useId, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { errorText, getProfileRemoval, removeProfile } from "@/lib/api";

type Props = { profile: ChildProfile; trigger?: ReactElement; children?: ReactNode; onDeleted: () => Promise<void> };

type Step =
  | { kind: "checking" }
  | { kind: "unreadable"; error: string }
  | { kind: "nothing_to_lose" }
  | { kind: "summary"; removal: ProfileRemoval }
  | { kind: "confirm"; removal: ProfileRemoval };

export function DeleteChildDialog({ profile, trigger, children, onDeleted }: Props) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>({ kind: "checking" });
  const [agreed, setAgreed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const agreeId = useId();
  const { name } = profile;

  async function openDialog(next: boolean) {
    setOpen(next);
    if (!next) return;
    setStep({ kind: "checking" });
    setAgreed(false);
    setError(null);
    try {
      const removal = await getProfileRemoval(profile.profileId);
      setStep(hasNothingToLose(removal) ? { kind: "nothing_to_lose" } : { kind: "summary", removal });
    } catch (caught) {
      setStep({ kind: "unreadable", error: errorText(caught) });
    }
  }

  async function remove() {
    setPending(true);
    setError(null);
    try {
      await removeProfile(profile.profileId);
      setOpen(false);
      await onDeleted();
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  const removeButton = (disabled: boolean) => (
    <AlertDialogAction variant="destructive" disabled={disabled || pending} onClick={() => void remove()}>
      {pending ? "Deleting…" : `Delete ${name}`}
    </AlertDialogAction>
  );

  return (
    <AlertDialog open={open} onOpenChange={(next) => void openDialog(next)}>
      <AlertDialogTrigger render={trigger ?? <Button variant="ghost" size="sm" />}>
        {children ?? "Delete"}
      </AlertDialogTrigger>
      <AlertDialogContent>
        {step.kind === "checking" && (
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {name}?</AlertDialogTitle>
            <AlertDialogDescription>Checking what {name} has…</AlertDialogDescription>
          </AlertDialogHeader>
        )}
        {step.kind === "unreadable" && (
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {name}?</AlertDialogTitle>
            <AlertDialogDescription>
              We couldn't check what would be deleted with {name}, so {name} can't be deleted right now. {step.error}
            </AlertDialogDescription>
          </AlertDialogHeader>
        )}
        {step.kind === "nothing_to_lose" && (
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {name}?</AlertDialogTitle>
            <AlertDialogDescription>{name}'s profile will be deleted. This can't be undone.</AlertDialogDescription>
          </AlertDialogHeader>
        )}
        {step.kind === "summary" && (
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {name}?</AlertDialogTitle>
            <AlertDialogDescription render={<div />} className="flex flex-col gap-2 text-left">
              <p>This deletes:</p>
              <ul className="flex list-disc flex-col gap-1 pl-5 text-left">
                {deletedItems(name, step.removal).map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <p>The quizzes themselves stay, and other children's results aren't affected.</p>
            </AlertDialogDescription>
          </AlertDialogHeader>
        )}
        {step.kind === "confirm" && (
          <AlertDialogHeader>
            <AlertDialogTitle>This can't be undone</AlertDialogTitle>
            <AlertDialogDescription render={<div />}>
              <label htmlFor={agreeId} className="flex items-start gap-3 text-left text-foreground">
                <Checkbox
                  id={agreeId}
                  className="mt-0.5"
                  checked={agreed}
                  onCheckedChange={(checked) => setAgreed(checked)}
                />
                <span>{agreement(name, step.removal)}</span>
              </label>
            </AlertDialogDescription>
          </AlertDialogHeader>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Keep {name}</AlertDialogCancel>
          {step.kind === "checking" && removeButton(true)}
          {step.kind === "nothing_to_lose" && removeButton(false)}
          {step.kind === "summary" && <Button onClick={() => setStep({ ...step, kind: "confirm" })}>Continue</Button>}
          {step.kind === "confirm" && removeButton(!agreed)}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function hasNothingToLose(removal: ProfileRemoval): boolean {
  return (
    removal.devices === 0 && removal.quizzes === 0 && removal.finishedAttempts === 0 && removal.attemptsInProgress === 0
  );
}

function counted(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function deletedItems(name: string, removal: ProfileRemoval): string[] {
  const items = [`${name}'s profile`];
  if (removal.devices > 0) items.push(`${counted(removal.devices, "device", "devices")}, which will be signed out`);
  if (removal.quizzes > 0) {
    items.push(`${counted(removal.quizzes, "quiz", "quizzes")} from ${name}'s To do and Done lists`);
  }
  if (removal.finishedAttempts > 0) {
    const toMark =
      removal.answersToMark > 0
        ? `, including ${counted(removal.answersToMark, "answer", "answers")} you haven't marked yet`
        : "";
    items.push(
      `${counted(removal.finishedAttempts, "finished attempt", "finished attempts")} with all their answers, scores and your marks${toMark}`,
    );
  }
  if (removal.attemptsInProgress > 0) {
    items.push(
      removal.attemptsInProgress === 1
        ? `The quiz ${name} is in the middle of`
        : `The ${removal.attemptsInProgress} quizzes ${name} is in the middle of`,
    );
  }
  return items;
}

function agreement(name: string, removal: ProfileRemoval): string {
  const parts = [`${name}'s profile`];
  if (removal.devices > 0) parts.push(counted(removal.devices, "device", "devices"));
  const attempts = removal.finishedAttempts + removal.attemptsInProgress;
  if (attempts === 1) parts.push("their attempt and its results");
  if (attempts === 2) parts.push("both attempts and their results");
  if (attempts > 2) parts.push(`all ${attempts} attempts and their results`);
  const listed = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
  return `I understand that ${listed} will be permanently deleted, and can't be recovered.`;
}
