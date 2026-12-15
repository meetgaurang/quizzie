import type { AttemptInProgressNotice } from "@quizzie/contract";
import { UsersIcon } from "lucide-react";
import { createContext, type ReactNode, useCallback, useContext, useRef, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const ConfirmEditContext = createContext<() => Promise<boolean>>(async () => true);

export function useConfirmEdit(): () => Promise<boolean> {
  return useContext(ConfirmEditContext);
}

function namesText(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

function agoText(iso: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

function startedText(notices: AttemptInProgressNotice[], now: number): string {
  const [only] = notices;
  if (only && notices.length === 1) {
    return `${only.childName} started this quiz ${agoText(only.startedAt, now)} and hasn't submitted it yet.`;
  }
  return `${namesText(notices.map((n) => n.childName))} have started this quiz and haven't submitted it yet.`;
}

function finishText(notices: AttemptInProgressNotice[]): string {
  const [only] = notices;
  return only && notices.length === 1
    ? `${only.childName} will finish the version they started and be marked against it.`
    : "They'll each finish the version they started and be marked against it.";
}

export function StartedQuizEdits({ notices, children }: { notices: AttemptInProgressNotice[]; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const answer = useRef<((confirmed: boolean) => void) | null>(null);

  const confirmEdit = useCallback(() => {
    if (notices.length === 0) return Promise.resolve(true);
    setOpen(true);
    return new Promise<boolean>((resolve) => {
      answer.current = resolve;
    });
  }, [notices.length]);

  const close = (confirmed: boolean) => {
    answer.current?.(confirmed);
    answer.current = null;
    setOpen(false);
  };

  return (
    <ConfirmEditContext.Provider value={confirmEdit}>
      {children}
      <AlertDialog open={open} onOpenChange={(next) => !next && close(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Save while it's being taken?</AlertDialogTitle>
            <AlertDialogDescription>
              {startedText(notices, Date.now())} {finishText(notices)} Children who start later get your changes.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Don't save</AlertDialogCancel>
            <AlertDialogAction onClick={() => close(true)}>Save anyway</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ConfirmEditContext.Provider>
  );
}

export function StartedQuizAlert({ notices }: { notices: AttemptInProgressNotice[] }) {
  if (notices.length === 0) return null;
  return (
    <Alert>
      <UsersIcon />
      <AlertTitle>{startedText(notices, Date.now())}</AlertTitle>
      <AlertDescription>You can still edit it. {finishText(notices)}</AlertDescription>
    </Alert>
  );
}
