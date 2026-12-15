import {
  type Answer,
  type ParentQuiz,
  type QuestionAnswerInput,
  type StoredQuestion,
  type StoredQuestionOf,
  toViewQuestion,
  type ViewQuestionOf,
} from "@quizzie/contract";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useId, useState } from "react";
import { MultiSelect, SingleChoice, TrueFalse } from "@/components/quiz-player/choice-questions";
import { Matching } from "@/components/quiz-player/matching";
import { Ordering } from "@/components/quiz-player/ordering";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, errorText, saveQuestionAnswer } from "@/lib/api";
import { useConfirmEdit } from "./started-quiz-edits";

export type EditableQuestion = Exclude<StoredQuestion, { type: "diagram_labelling" }>;

type FieldsProps<T extends EditableQuestion["type"]> = {
  question: StoredQuestionOf<T>;
  onChange: (input: QuestionAnswerInput | null) => void;
};

function viewOf<T extends EditableQuestion["type"]>(question: StoredQuestionOf<T>): ViewQuestionOf<T> {
  return toViewQuestion(question, (image) => `/quiz-images/${image.imageId}`) as ViewQuestionOf<T>;
}

function lines(text: string): string[] {
  return [...new Set(text.split("\n").map((line) => line.trim()))].filter(Boolean);
}

export function currentAnswer(question: EditableQuestion): QuestionAnswerInput | null {
  switch (question.type) {
    case "single_choice":
      return question.correctOptionId === null
        ? null
        : { type: question.type, correctOptionId: question.correctOptionId };
    case "multi_select":
      return question.correctOptionIds === null
        ? null
        : { type: question.type, correctOptionIds: question.correctOptionIds };
    case "true_false":
      return question.correctAnswer === null ? null : { type: question.type, correctAnswer: question.correctAnswer };
    case "short_answer":
      return question.acceptedAnswers === null
        ? null
        : { type: question.type, acceptedAnswers: question.acceptedAnswers };
    case "matching":
      return question.correctPairs === null ? null : { type: question.type, correctPairs: question.correctPairs };
    case "ordering":
      return question.correctOrder === null ? null : { type: question.type, correctOrder: question.correctOrder };
    case "fill_in_blanks": {
      const blanks = question.blanks.map((blank) => ({ id: blank.id, acceptedAnswers: blank.acceptedAnswers ?? [] }));
      return blanks.every((blank) => blank.acceptedAnswers.length > 0) ? { type: question.type, blanks } : null;
    }
    case "descriptive":
      return question.rubric === null
        ? null
        : { type: question.type, rubric: question.rubric, modelAnswer: question.modelAnswer };
  }
}

function ChoiceFields({ question, onChange }: FieldsProps<"single_choice" | "multi_select" | "true_false">) {
  const [draft, setDraft] = useState<Answer | null>(() => {
    switch (question.type) {
      case "single_choice":
        return question.correctOptionId === null ? null : { type: question.type, optionId: question.correctOptionId };
      case "multi_select":
        return question.correctOptionIds === null
          ? null
          : { type: question.type, optionIds: question.correctOptionIds };
      case "true_false":
        return question.correctAnswer === null ? null : { type: question.type, value: question.correctAnswer };
    }
  });
  const change = (answer: Answer | null) => {
    setDraft(answer);
    if (answer?.type === "single_choice") onChange({ type: answer.type, correctOptionId: answer.optionId });
    else if (answer?.type === "multi_select" && answer.optionIds.length > 0)
      onChange({ type: answer.type, correctOptionIds: answer.optionIds });
    else if (answer?.type === "true_false") onChange({ type: answer.type, correctAnswer: answer.value });
    else onChange(null);
  };
  switch (question.type) {
    case "single_choice":
      return (
        <SingleChoice
          question={viewOf<"single_choice">(question)}
          answer={draft?.type === "single_choice" ? draft : null}
          onChange={change}
        />
      );
    case "multi_select":
      return (
        <MultiSelect
          question={viewOf<"multi_select">(question)}
          answer={draft?.type === "multi_select" ? draft : null}
          onChange={change}
        />
      );
    case "true_false":
      return (
        <TrueFalse
          question={viewOf<"true_false">(question)}
          answer={draft?.type === "true_false" ? draft : null}
          onChange={change}
        />
      );
  }
}

function MatchingFields({ question, onChange }: FieldsProps<"matching">) {
  const [pairs, setPairs] = useState(question.correctPairs ?? []);
  return (
    <Matching
      question={viewOf<"matching">(question)}
      answer={{ type: "matching", pairs }}
      onChange={(answer) => {
        const next = answer?.pairs ?? [];
        setPairs(next);
        const complete = question.leftItems.every((left) => next.some((pair) => pair.leftId === left.id));
        onChange(complete ? { type: "matching", correctPairs: next } : null);
      }}
    />
  );
}

function OrderingFields({ question, onChange }: FieldsProps<"ordering">) {
  const [order, setOrder] = useState(question.correctOrder ?? question.items.map((item) => item.id));
  return (
    <Ordering
      question={viewOf<"ordering">(question)}
      answer={{ type: "ordering", order }}
      onChange={(answer) => {
        const next = answer?.order ?? order;
        setOrder(next);
        onChange({ type: "ordering", correctOrder: next });
      }}
    />
  );
}

function AcceptedAnswersField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Textarea id={id} rows={2} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

const ACCEPTED_HINT = "Put each answer that should count as correct on its own line.";

function ShortAnswerFields({ question, onChange }: FieldsProps<"short_answer">) {
  const id = useId();
  const [text, setText] = useState((question.acceptedAnswers ?? []).join("\n"));
  return (
    <div className="flex flex-col gap-2">
      <AcceptedAnswersField
        id={id}
        label="Accepted answers"
        value={text}
        onChange={(value) => {
          setText(value);
          const answers = lines(value);
          onChange(answers.length > 0 ? { type: "short_answer", acceptedAnswers: answers } : null);
        }}
      />
      <p className="text-muted-foreground">{ACCEPTED_HINT}</p>
    </div>
  );
}

function BlanksFields({ question, onChange }: FieldsProps<"fill_in_blanks">) {
  const id = useId();
  const [texts, setTexts] = useState(() =>
    Object.fromEntries(question.blanks.map((blank) => [blank.id, (blank.acceptedAnswers ?? []).join("\n")])),
  );
  const change = (blankId: string, value: string) => {
    const next = { ...texts, [blankId]: value };
    setTexts(next);
    const blanks = question.blanks.map((blank) => ({ id: blank.id, acceptedAnswers: lines(next[blank.id] ?? "") }));
    onChange(blanks.every((blank) => blank.acceptedAnswers.length > 0) ? { type: "fill_in_blanks", blanks } : null);
  };
  return (
    <div className="flex flex-col gap-3">
      {question.blanks.map((blank, index) => (
        <AcceptedAnswersField
          key={blank.id}
          id={`${id}-${blank.id}`}
          label={`Blank ${index + 1}: accepted answers`}
          value={texts[blank.id] ?? ""}
          onChange={(value) => change(blank.id, value)}
        />
      ))}
      <p className="text-muted-foreground">
        {ACCEPTED_HINT}
        {question.wordBank && ` Answers must come from the word bank: ${question.wordBank.join(" · ")}.`}
      </p>
    </div>
  );
}

type RubricRow = { key: number; criterion: string; description: string; maxPoints: string };

function DescriptiveFields({ question, onChange }: FieldsProps<"descriptive">) {
  const id = useId();
  const [rows, setRows] = useState<RubricRow[]>(() =>
    (question.rubric ?? [{ criterion: "", description: "", maxPoints: 1 }]).map((criterion, index) => ({
      key: index,
      criterion: criterion.criterion,
      description: criterion.description,
      maxPoints: String(criterion.maxPoints),
    })),
  );
  const [modelAnswer, setModelAnswer] = useState(question.modelAnswer ?? "");

  const update = (nextRows: RubricRow[], nextModelAnswer: string) => {
    setRows(nextRows);
    setModelAnswer(nextModelAnswer);
    const rubric = nextRows.map((row) => ({
      criterion: row.criterion.trim(),
      description: row.description.trim(),
      maxPoints: Number(row.maxPoints),
    }));
    const complete = rubric.length > 0 && rubric.every((row) => row.criterion && row.description && row.maxPoints > 0);
    onChange(complete ? { type: "descriptive", rubric, modelAnswer: nextModelAnswer.trim() || null } : null);
  };
  const setRow = (key: number, change: Partial<RubricRow>) =>
    update(
      rows.map((row) => (row.key === key ? { ...row, ...change } : row)),
      modelAnswer,
    );
  const total = rows.reduce((sum, row) => sum + (Number(row.maxPoints) || 0), 0);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground">
        The rubric is how written answers are marked. Its points add up to the question's points.
      </p>
      <ol className="flex flex-col gap-3">
        {rows.map((row, index) => (
          <li key={row.key} className="flex flex-col gap-2 rounded-lg border p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">Criterion {index + 1}</span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove criterion ${index + 1}`}
                disabled={rows.length === 1}
                onClick={() =>
                  update(
                    rows.filter((other) => other.key !== row.key),
                    modelAnswer,
                  )
                }
              >
                <Trash2Icon />
              </Button>
            </div>
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_6rem]">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${id}-${row.key}-name`}>Name</Label>
                <Input
                  id={`${id}-${row.key}-name`}
                  value={row.criterion}
                  maxLength={200}
                  onChange={(event) => setRow(row.key, { criterion: event.target.value })}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${id}-${row.key}-points`}>Points</Label>
                <Input
                  id={`${id}-${row.key}-points`}
                  type="number"
                  min={0.5}
                  max={100}
                  step={0.5}
                  value={row.maxPoints}
                  onChange={(event) => setRow(row.key, { maxPoints: event.target.value })}
                />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${id}-${row.key}-description`}>What earns the points</Label>
              <Textarea
                id={`${id}-${row.key}-description`}
                rows={2}
                maxLength={1000}
                value={row.description}
                onChange={(event) => setRow(row.key, { description: event.target.value })}
              />
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={rows.length >= 10}
          onClick={() =>
            update(
              [
                ...rows,
                { key: Math.max(...rows.map((row) => row.key)) + 1, criterion: "", description: "", maxPoints: "1" },
              ],
              modelAnswer,
            )
          }
        >
          <PlusIcon />
          Add criterion
        </Button>
        <span className="text-muted-foreground">Total: {Math.round(total * 100) / 100} points</span>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-model`}>Model answer (optional)</Label>
        <Textarea
          id={`${id}-model`}
          rows={4}
          value={modelAnswer}
          onChange={(event) => update(rows, event.target.value)}
        />
      </div>
    </div>
  );
}

function AnswerFields({
  question,
  onChange,
}: {
  question: EditableQuestion;
  onChange: (input: QuestionAnswerInput | null) => void;
}) {
  switch (question.type) {
    case "single_choice":
    case "multi_select":
    case "true_false":
      return <ChoiceFields question={question} onChange={onChange} />;
    case "matching":
      return <MatchingFields question={question} onChange={onChange} />;
    case "ordering":
      return <OrderingFields question={question} onChange={onChange} />;
    case "short_answer":
      return <ShortAnswerFields question={question} onChange={onChange} />;
    case "fill_in_blanks":
      return <BlanksFields question={question} onChange={onChange} />;
    case "descriptive":
      return <DescriptiveFields question={question} onChange={onChange} />;
  }
}

const MISSING: Record<EditableQuestion["type"], string> = {
  single_choice: "Choose the correct option to save.",
  multi_select: "Tick at least one correct option to save.",
  true_false: "Choose True or False to save.",
  short_answer: "Add at least one accepted answer to save.",
  matching: "Choose a match for every item to save.",
  ordering: "Put the items in order to save.",
  fill_in_blanks: "Add at least one accepted answer for every blank to save.",
  descriptive: "Give every criterion a name, points and what earns them to save.",
};

export function AnswerEditor({
  quiz,
  question,
  onSaved,
  onCancel,
}: {
  quiz: ParentQuiz;
  question: EditableQuestion;
  onSaved: () => Promise<void>;
  onCancel: () => void;
}) {
  const [input, setInput] = useState(() => currentAnswer(question));
  const [pending, setPending] = useState(false);
  const confirmEdit = useConfirmEdit();
  const [failure, setFailure] = useState<{ message: string; problems: string[] } | null>(null);

  async function save() {
    if (!input) return;
    if (!(await confirmEdit())) return;
    setPending(true);
    setFailure(null);
    try {
      await saveQuestionAnswer(quiz.quizId, question.id, input);
      await onSaved();
      onCancel();
    } catch (caught) {
      setFailure({ message: errorText(caught), problems: caught instanceof ApiError ? caught.problems : [] });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-primary/40 bg-primary/5 p-3 sm:p-4">
      <p className="font-medium">Set the correct answer</p>
      <AnswerFields question={question} onChange={setInput} />
      {!input && <p className="text-muted-foreground">{MISSING[question.type]}</p>}
      {failure && (
        <div role="alert" className="text-destructive">
          <p>{failure.message}</p>
          {failure.problems.length > 0 && (
            <ul className="list-disc pl-5">
              {failure.problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void save()} disabled={!input || pending}>
          {pending ? "Saving…" : "Save answer"}
        </Button>
        <Button variant="outline" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
