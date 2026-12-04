import type { ChildProfile, ParentQuiz } from "@quizzie/contract";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { errorText, saveAssignments } from "@/lib/api";

type Props = { quiz: ParentQuiz; profiles: ChildProfile[]; onSaved: () => Promise<void> };

export function AssignmentsForm({ quiz, profiles, onSaved }: Props) {
  const [selected, setSelected] = useState<string[]>(quiz.assignedProfileIds);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ kind: "saved" | "error"; text: string } | null>(null);
  const changed = [...selected].sort().join() !== [...quiz.assignedProfileIds].sort().join();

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
      await saveAssignments(quiz.quizId, selected);
      await onSaved();
      setMessage({ kind: "saved", text: "Saved." });
    } catch (caught) {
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
            <label htmlFor={`assign-${profile.profileId}`} className="flex items-center gap-3 text-sm">
              <Checkbox
                id={`assign-${profile.profileId}`}
                checked={selected.includes(profile.profileId)}
                onCheckedChange={(checked) => toggle(profile.profileId, checked)}
              />
              {profile.name}
            </label>
          </li>
        ))}
      </ul>
      {quiz.status === "draft" && (
        <p className="text-xs text-muted-foreground">Children see the quiz once it's published.</p>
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
