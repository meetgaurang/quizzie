import type { ChildProfile, ParentQuiz } from "@quizzie/contract";
import { Link } from "@tanstack/react-router";
import { Fragment, useState } from "react";
import { ChildAvatar } from "@/components/child-avatar";
import { Button } from "@/components/ui/button";
import { assignQuiz, cancelReassign, errorText, reassignQuiz, unassignQuiz } from "@/lib/api";
import { type ChildQuizStatus, childQuizStatus, finishedOf, statusParts } from "@/lib/child-quiz-status";

type Props = { quiz: ParentQuiz; profiles: ChildProfile[]; onChanged: () => Promise<void> };

type Action = { label: string; pendingLabel: string; run: (quizId: string, profileId: string) => Promise<ParentQuiz> };

const ACTIONS: Record<ChildQuizStatus["kind"], Action | null> = {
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

function statusOf(quiz: ParentQuiz, profileId: string): ChildQuizStatus {
  const taking = quiz.attemptsInProgress.find((notice) => notice.profileId === profileId);
  return childQuizStatus({
    assigned: quiz.assignedProfileIds.includes(profileId),
    takingSince: taking?.startedAt ?? null,
    finished: quiz.finished.find((entry) => entry.profileId === profileId),
  });
}

type RowProps = {
  quizId: string;
  profile: ChildProfile;
  status: ChildQuizStatus;
  now: number;
  onChanged: () => Promise<void>;
};

function ChildRow({ quizId, profile, status, now, onChanged }: RowProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const action = ACTIONS[status.kind];
  const finished = finishedOf(status);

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
          <StatusLine status={status} now={now} />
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
            <ResultsLink
              quizId={quizId}
              profileId={profile.profileId}
              toMark={finished.toMark}
              label={`for ${profile.name}`}
            />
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

export function StatusLine({ status, now }: { status: ChildQuizStatus; now: number }) {
  return (
    <p className="text-sm text-muted-foreground">
      {statusParts(status, now).map((part, index) => (
        <Fragment key={part}>
          {index > 0 && " · "}
          <span className="whitespace-nowrap">{part}</span>
        </Fragment>
      ))}
    </p>
  );
}

type ResultsLinkProps = { quizId: string; profileId: string; toMark: number; label: string };

export function ResultsLink({ quizId, profileId, toMark, label }: ResultsLinkProps) {
  const text = toMark > 0 ? "Mark answers" : "View results";
  return (
    <Link
      to="/quizzes/$quizId/children/$profileId"
      params={{ quizId, profileId }}
      aria-label={`${text} ${label}`}
      className="rounded-sm text-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {text}
    </Link>
  );
}
