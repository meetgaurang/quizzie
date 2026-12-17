import type { ChildProfile, ParentQuiz } from "@quizzie/contract";
import { Link } from "@tanstack/react-router";
import { CheckIcon, LockIcon } from "lucide-react";
import { useState } from "react";
import { ChildAvatar } from "@/components/child-avatar";
import { AvatarBadge } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ApiError, errorText, saveAssignments } from "@/lib/api";
import { cn } from "@/lib/utils";

type Props = { quiz: ParentQuiz; profiles: ChildProfile[]; onSaved: () => Promise<void> };

export function AssignmentsForm({ quiz, profiles, onSaved }: Props) {
  const [selected, setSelected] = useState<string[]>(quiz.assignedProfileIds);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ kind: "saved" | "error"; text: string } | null>(null);
  const midQuiz = new Set(quiz.attemptsInProgress.map((notice) => notice.profileId));
  const chosen = [...new Set([...selected, ...midQuiz])];
  const changed = [...chosen].sort().join() !== [...quiz.assignedProfileIds].sort().join();

  if (profiles.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Add your children on the{" "}
        <Link to="/children" className="underline underline-offset-4">
          Children page
        </Link>{" "}
        first.
      </p>
    );
  }

  function toggle(profileId: string, checked: boolean) {
    setSelected((current) => (checked ? [...current, profileId] : current.filter((id) => id !== profileId)));
    setMessage(null);
  }

  async function save() {
    setPending(true);
    setMessage(null);
    try {
      await saveAssignments(quiz.quizId, chosen);
      await onSaved();
      setMessage({ kind: "saved", text: "Saved." });
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "child_mid_quiz") await onSaved();
      setMessage({ kind: "error", text: errorText(caught) });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-wrap gap-x-3 gap-y-4">
        {profiles.map((profile) => {
          const locked = midQuiz.has(profile.profileId);
          const on = chosen.includes(profile.profileId);
          return (
            <li key={profile.profileId}>
              <label
                className={cn(
                  "group flex w-20 flex-col items-center gap-2 rounded-xl p-1 text-sm has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                  locked ? "cursor-not-allowed" : "cursor-pointer",
                )}
              >
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={on}
                  disabled={locked}
                  aria-describedby={locked ? "mid-quiz-note" : undefined}
                  onChange={(event) => toggle(profile.profileId, event.target.checked)}
                />
                <ChildAvatar
                  name={profile.name}
                  color={profile.avatarColor}
                  large
                  className={cn(
                    "transition-[opacity,box-shadow]",
                    on ? "ring-3 ring-primary ring-offset-2 ring-offset-card" : "opacity-40 group-hover:opacity-70",
                  )}
                >
                  {on && (
                    <AvatarBadge className="size-6! bg-primary ring-card [&>svg]:size-3.5!">
                      {locked ? <LockIcon /> : <CheckIcon />}
                    </AvatarBadge>
                  )}
                </ChildAvatar>
                <span className={cn("w-full truncate text-center", on ? "font-medium" : "text-muted-foreground")}>
                  {profile.name}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {midQuiz.size > 0 && (
        <p id="mid-quiz-note" className="text-sm text-muted-foreground">
          {midQuizNote(profiles.filter((profile) => midQuiz.has(profile.profileId)).map((profile) => profile.name))}
        </p>
      )}
      <div className="flex items-center gap-3">
        <Button variant="outline" onClick={() => void save()} disabled={!changed || pending}>
          {pending ? "Saving…" : "Save"}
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
    </div>
  );
}

function midQuizNote(names: string[]): string {
  const [only] = names;
  if (names.length === 1 && only) return `${only} is taking it now. You can take ${only} off once it's submitted.`;
  const who = `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `${who} are taking it now. You can take them off once they've submitted it.`;
}
