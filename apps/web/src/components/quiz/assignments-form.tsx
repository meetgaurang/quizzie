import type { ChildProfile, ParentQuiz } from "@quizzie/contract";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ApiError, errorText, saveAssignments } from "@/lib/api";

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
      <ul className="flex flex-col gap-3">
        {profiles.map((profile) => (
          <li key={profile.profileId}>
            <label htmlFor={`assign-${profile.profileId}`} className="flex items-start gap-3 text-sm">
              <Checkbox
                id={`assign-${profile.profileId}`}
                checked={chosen.includes(profile.profileId)}
                disabled={midQuiz.has(profile.profileId)}
                aria-describedby={midQuiz.has(profile.profileId) ? `mid-quiz-${profile.profileId}` : undefined}
                onCheckedChange={(checked) => toggle(profile.profileId, checked)}
              />
              <span className="flex flex-col gap-0.5">
                {profile.name}
                {midQuiz.has(profile.profileId) && (
                  <span id={`mid-quiz-${profile.profileId}`} className="text-muted-foreground">
                    Taking it now. You can take {profile.name} off once it's submitted.
                  </span>
                )}
              </span>
            </label>
          </li>
        ))}
      </ul>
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
