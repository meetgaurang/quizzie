import type { MarkForm, MarkInput, ParentAttempt, ParentResultRow } from "@quizzie/contract";
import { CheckIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { AnswerLines, OutcomeBadge } from "@/components/quiz-result";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorText, saveMark } from "@/lib/api";
import { cn } from "@/lib/utils";

type Props = {
  quizId: string;
  childName: string;
  attempt: ParentAttempt;
  onMarked: (attempts: ParentAttempt[]) => void;
};

export function AttemptResults({ quizId, childName, attempt, onMarked }: Props) {
  return (
    <ol className="flex flex-col gap-3">
      {attempt.questions.map((row) => {
        const toMark = row.marking.by === "you" && row.marking.mark === null;
        return (
          <li
            key={row.questionId}
            className={cn(
              "flex flex-col gap-3 rounded-xl border bg-card p-4",
              toMark && "border-primary ring-1 ring-primary",
            )}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-medium">Question {row.number}</h2>
              <OutcomeBadge outcome={row.outcome} />
            </div>
            <p className="whitespace-pre-line">{row.prompt}</p>
            <AnswerLines title={`${childName}'s answer`} lines={row.yourAnswer} empty="Not answered" />
            {row.correctAnswer && !(row.outcome.kind === "result" && row.outcome.result === "correct") && (
              <AnswerLines title="Correct answer" lines={row.correctAnswer} />
            )}
            <Marking
              key={`${attempt.attemptId}-${row.questionId}`}
              quizId={quizId}
              attemptId={attempt.attemptId}
              row={row}
              onMarked={onMarked}
            />
          </li>
        );
      })}
    </ol>
  );
}

type MarkingProps = {
  quizId: string;
  attemptId: string;
  row: ParentResultRow;
  onMarked: (attempts: ParentAttempt[]) => void;
};

function Marking({ quizId, attemptId, row, onMarked }: MarkingProps) {
  const { marking } = row;
  const [editing, setEditing] = useState(false);

  if (marking.by === "automatic") return null;
  if (marking.by === "ai") {
    return row.outcome.kind === "awaiting_marking" ? (
      <p className="text-sm text-muted-foreground">Waiting for AI marking.</p>
    ) : (
      <p className="text-sm text-muted-foreground">Marked by AI.</p>
    );
  }
  if (marking.mark && !editing) {
    return (
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Marked by you.</p>
        <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
          Change mark
        </Button>
      </div>
    );
  }
  return (
    <MarkEditor
      form={marking.form}
      initial={marking.mark}
      maxPoints={row.maxPoints}
      onCancel={marking.mark ? () => setEditing(false) : undefined}
      onSave={async (mark) => {
        onMarked(await saveMark(quizId, attemptId, row.questionId, mark));
        setEditing(false);
      }}
    />
  );
}

type EditorProps = {
  form: MarkForm;
  initial: MarkInput | null;
  maxPoints: number;
  onSave: (mark: MarkInput) => Promise<void>;
  onCancel: (() => void) | undefined;
};

function MarkEditor({ form, initial, maxPoints, onSave, onCancel }: EditorProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(mark: MarkInput) {
    setPending(true);
    setError(null);
    try {
      await onSave(mark);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-dashed p-3">
      <h3 className="font-medium">Your mark</h3>
      {form.kind === "right_or_wrong" && (
        <RightOrWrongEditor
          initial={initial?.kind === "right_or_wrong" ? initial.right : null}
          maxPoints={maxPoints}
          pending={pending}
          onSave={(right) => void save({ kind: "right_or_wrong", right })}
        />
      )}
      {form.kind === "parts" && (
        <PartsEditor
          form={form}
          initial={initial?.kind === "parts" ? initial.rightPartIds : []}
          pending={pending}
          onSave={(rightPartIds) => void save({ kind: "parts", rightPartIds })}
        />
      )}
      {form.kind === "rubric" && (
        <RubricEditor
          form={form}
          initial={initial?.kind === "rubric" ? initial.criterionPoints : null}
          pending={pending}
          onSave={(criterionPoints) => void save({ kind: "rubric", criterionPoints })}
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {onCancel && (
        <Button variant="ghost" size="sm" className="self-start" disabled={pending} onClick={onCancel}>
          Keep the mark
        </Button>
      )}
    </div>
  );
}

type RightOrWrongProps = {
  initial: boolean | null;
  maxPoints: number;
  pending: boolean;
  onSave: (right: boolean) => void;
};

function RightOrWrongEditor({ initial, maxPoints, pending, onSave }: RightOrWrongProps) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">
        Right earns {maxPoints} {maxPoints === 1 ? "point" : "points"}; wrong earns none.
      </p>
      <div className="flex gap-2">
        <Button variant={initial === true ? "default" : "outline"} disabled={pending} onClick={() => onSave(true)}>
          <CheckIcon />
          Right
        </Button>
        <Button variant={initial === false ? "default" : "outline"} disabled={pending} onClick={() => onSave(false)}>
          <XIcon />
          Wrong
        </Button>
      </div>
    </div>
  );
}

type PartsProps = {
  form: Extract<MarkForm, { kind: "parts" }>;
  initial: string[];
  pending: boolean;
  onSave: (rightPartIds: string[]) => void;
};

function PartsEditor({ form, initial, pending, onSave }: PartsProps) {
  const [decisions, setDecisions] = useState<Record<string, boolean | undefined>>(() =>
    initial.length > 0
      ? Object.fromEntries(
          form.parts.filter((part) => !part.matched).map((part) => [part.id, initial.includes(part.id)]),
        )
      : {},
  );
  const open = form.parts.filter((part) => !part.matched);
  const decided = open.every((part) => decisions[part.id] !== undefined);

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {form.parts.map((part) => (
          <li key={part.id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0">
              <span className="text-muted-foreground">{part.label}</span>{" "}
              {part.text ? (
                <span className="wrap-anywhere">{part.text}</span>
              ) : (
                <em className="text-muted-foreground">Not answered</em>
              )}
            </span>
            {part.matched ? (
              <span className="flex items-center gap-1 text-sm text-muted-foreground [&>svg]:size-4">
                <CheckIcon />
                Accepted answer
              </span>
            ) : (
              <span className="flex gap-2">
                {[true, false].map((right) => (
                  <Button
                    key={String(right)}
                    size="sm"
                    variant={decisions[part.id] === right ? "default" : "outline"}
                    aria-pressed={decisions[part.id] === right}
                    aria-label={`${right ? "Right" : "Wrong"}: ${part.label} ${part.text}`}
                    disabled={pending}
                    onClick={() => setDecisions((current) => ({ ...current, [part.id]: right }))}
                  >
                    {right ? <CheckIcon /> : <XIcon />}
                    {right ? "Right" : "Wrong"}
                  </Button>
                ))}
              </span>
            )}
          </li>
        ))}
      </ul>
      <Button
        className="self-start"
        disabled={!decided || pending}
        onClick={() => onSave(open.filter((part) => decisions[part.id]).map((part) => part.id))}
      >
        {pending ? "Saving…" : "Save mark"}
      </Button>
    </div>
  );
}

type RubricProps = {
  form: Extract<MarkForm, { kind: "rubric" }>;
  initial: number[] | null;
  pending: boolean;
  onSave: (criterionPoints: number[]) => void;
};

function RubricEditor({ form, initial, pending, onSave }: RubricProps) {
  const [values, setValues] = useState<string[]>(() =>
    form.criteria.map((_, index) => (initial?.[index] === undefined ? "" : String(initial[index]))),
  );
  const points = values.map((value) => (value.trim() === "" ? Number.NaN : Number(value)));
  const valid = points.every((value, index) => value >= 0 && value <= (form.criteria[index]?.maxPoints ?? 0));
  const total = form.criteria.reduce((sum, criterion) => sum + criterion.maxPoints, 0);
  const awarded = valid ? Math.round(points.reduce((sum, value) => sum + value, 0) * 100) / 100 : null;

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {form.criteria.map((criterion, index) => {
          const id = `criterion-${index}`;
          return (
            <li key={criterion.criterion} className="flex items-start justify-between gap-3">
              <label htmlFor={id} className="min-w-0">
                <span className="block font-medium">{criterion.criterion}</span>
                <span className="block text-sm text-muted-foreground">{criterion.description}</span>
              </label>
              <span className="flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground">
                <Input
                  id={id}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={criterion.maxPoints}
                  step={0.5}
                  className="w-16 text-base text-foreground"
                  value={values[index] ?? ""}
                  disabled={pending}
                  onChange={(event) =>
                    setValues((current) => current.map((value, at) => (at === index ? event.target.value : value)))
                  }
                />
                / {criterion.maxPoints}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={!valid || pending} onClick={() => onSave(points)}>
          {pending ? "Saving…" : "Save mark"}
        </Button>
        <span className="text-sm text-muted-foreground">
          {awarded === null ? "Enter points for each part" : `${awarded} out of ${total}`}
        </span>
      </div>
    </div>
  );
}
