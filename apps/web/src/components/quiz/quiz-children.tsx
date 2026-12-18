import type { ChildProfile, FinishedChild, ParentQuiz } from "@quizzie/contract";
import { Link } from "@tanstack/react-router";
import { Fragment, useState } from "react";
import { ChildAvatar } from "@/components/child-avatar";
import { Button } from "@/components/ui/button";
import { assignQuiz, cancelReassign, errorText, reassignQuiz, unassignQuiz } from "@/lib/api";
import { agoText, scoreText } from "@/lib/quiz-labels";

type Props = { quiz: ParentQuiz; profiles: ChildProfile[]; onChanged: () => Promise<void> };

type Status =
  | { kind: "not_assigned" }
  | { kind: "to_do" }
  | { kind: "taking"; startedAt: string; finished: FinishedChild | undefined }
  | { kind: "finished"; finished: FinishedChild }
  | { kind: "reassigned"; finished: FinishedChild };

type Action = { label: string; pendingLabel: string; run: (quizId: string, profileId: string) => Promise<ParentQuiz> };

const ACTIONS: Record<Status["kind"], Action | null> = {
  not_assigned: { label: "Assign", pendingLabel: "Assigning…", run: assignQuiz },
  to_do: { label: "Unassign", pendingLabel: "Unassigning…", run: unassignQuiz },
  taking: null,
  finished: { label: "Reassign", pendingLabel: "Reassigning…", run: reassignQuiz },
  reassigned: { label: "Unassign", pendingLabel: "Unassigning…", run: cancelReassign },
};

export function QuizChildren({ quiz, profiles, onChanged }: Props) {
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

  const now = Date.now();
  return (
    <ul className="flex flex-col divide-y">
      {profiles.map((profile) => (
        <ChildRow
          key={profile.profileId}
          quizId={quiz.quizId}
          profile={profile}
          status={statusOf(quiz, profile.profileId)}
          now={now}
          onChanged={onChanged}
        />
      ))}
    </ul>
  );
}

function statusOf(quiz: ParentQuiz, profileId: string): Status {
  const taking = quiz.attemptsInProgress.find((notice) => notice.profileId === profileId);
  const finished = quiz.finished.find((entry) => entry.profileId === profileId);
  if (taking) return { kind: "taking", startedAt: taking.startedAt, finished };
  if (finished) return { kind: finished.next === "reassigned" ? "reassigned" : "finished", finished };
  return quiz.assignedProfileIds.includes(profileId) ? { kind: "to_do" } : { kind: "not_assigned" };
}

function statusParts(status: Status, now: number): string[] {
  switch (status.kind) {
    case "not_assigned":
      return ["Not assigned"];
    case "to_do":
      return ["To do"];
    case "taking":
      return ["Taking it now", `started ${agoText(status.startedAt, now)}`];
    case "reassigned":
      return ["Reassigned", `last time ${scoreText(status.finished.marks)}`];
    case "finished": {
      const { finished } = status;
      return [
        `Finished ${agoText(finished.lastSubmittedAt, now)}`,
        scoreText(finished.marks),
        ...(finished.attemptsSubmitted > 1 ? [`${finished.attemptsSubmitted} attempts`] : []),
      ];
    }
  }
}

type RowProps = {
  quizId: string;
  profile: ChildProfile;
  status: Status;
  now: number;
  onChanged: () => Promise<void>;
};

function ChildRow({ quizId, profile, status, now, onChanged }: RowProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const action = ACTIONS[status.kind];
  const finished = status.kind === "not_assigned" || status.kind === "to_do" ? undefined : status.finished;

  async function act(chosen: Action) {
    setPending(true);
    setError(null);
    try {
      await chosen.run(quizId, profile.profileId);
    } catch (caught) {
      setError(errorText(caught));
    }
    await onChanged();
    setPending(false);
  }

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0">
      <div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
        <ChildAvatar name={profile.name} color={profile.avatarColor} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{profile.name}</p>
          <p className="text-sm text-muted-foreground">
            {statusParts(status, now).map((part, index) => (
              <Fragment key={part}>
                {index > 0 && " · "}
                <span className="whitespace-nowrap">{part}</span>
              </Fragment>
            ))}
          </p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
      </div>
      {(finished || action) && (
        <div className="ml-auto flex shrink-0 items-center gap-4">
          {finished && (
            <Link
              to="/quizzes/$quizId/children/$profileId"
              params={{ quizId, profileId: profile.profileId }}
              aria-label={`${finished.toMark > 0 ? "Mark answers" : "View results"} for ${profile.name}`}
              className="rounded-sm text-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {finished.toMark > 0 ? "Mark answers" : "View results"}
            </Link>
          )}
          {action && (
            <Button
              variant="outline"
              size="sm"
              disabled={pending}
              aria-label={`${action.label} ${profile.name}`}
              onClick={() => void act(action)}
            >
              {pending ? action.pendingLabel : action.label}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
