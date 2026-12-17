import {
  type AnswerOf,
  countWords,
  DESCRIPTIVE_LIMITS,
  SHORT_TEXT_LIMIT,
  type ViewQuestionOf,
} from "@quizzie/contract";
import { Fragment } from "react";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { Counter, Hint, QuizImageView } from "./shared";

type TextPart = { id: string; text: string };

const FIELD_SIZE = "h-11 px-3 md:text-base";

type Props<T extends "short_answer" | "diagram_labelling" | "fill_in_blanks" | "descriptive"> = {
  question: ViewQuestionOf<T>;
  answer: AnswerOf<T> | null;
  onChange: (answer: AnswerOf<T> | null) => void;
};

export function ShortAnswer({ question, answer, onChange }: Props<"short_answer">) {
  const text = answer?.text ?? "";
  const inputId = `${question.id}-answer`;
  return (
    <div className="grid gap-2">
      <label htmlFor={inputId} className="text-sm font-medium">
        Your answer
      </label>
      <Input
        id={inputId}
        type="text"
        autoComplete="off"
        maxLength={SHORT_TEXT_LIMIT}
        className={FIELD_SIZE}
        value={text}
        onChange={(e) => onChange({ type: "short_answer", text: e.target.value })}
      />
      <div className="text-right">
        <Counter current={text.length} limit={SHORT_TEXT_LIMIT} unit="characters" />
      </div>
    </div>
  );
}

function setPart(parts: TextPart[], id: string, text: string): TextPart[] {
  return [...parts.filter((p) => p.id !== id), { id, text }];
}

function partText(parts: TextPart[] | undefined, id: string): string {
  return parts?.find((p) => p.id === id)?.text ?? "";
}

function WordBankSelect({
  id,
  label,
  value,
  wordBank,
  onChange,
  className = "w-full",
}: {
  id: string;
  label: string;
  value: string;
  wordBank: string[];
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <NativeSelect
      id={id}
      aria-label={label}
      size="lg"
      className={className}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <NativeSelectOption value="">Choose a word…</NativeSelectOption>
      {wordBank.map((word) => (
        <NativeSelectOption key={word} value={word}>
          {word}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

export function DiagramLabelling({ question, answer, onChange }: Props<"diagram_labelling">) {
  const update = (id: string, text: string) =>
    onChange({ type: "diagram_labelling", labels: setPart(answer?.labels ?? [], id, text) });
  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,16rem)]">
      <QuizImageView image={question.image} className="w-full" />
      <div className="grid content-start gap-3">
        <Hint>{question.wordBank ? "Choose a word for each marker." : "Type a name for each marker."}</Hint>
        {question.labels.map((label) => {
          const fieldId = `${question.id}-${label.id}`;
          const value = partText(answer?.labels, label.id);
          return (
            <div key={label.id} className="flex items-center gap-3">
              <label
                htmlFor={fieldId}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-foreground text-sm font-bold text-background"
              >
                <span className="sr-only">Marker </span>
                {label.marker}
              </label>
              {question.wordBank ? (
                <WordBankSelect
                  id={fieldId}
                  label={`Marker ${label.marker}`}
                  value={value}
                  wordBank={question.wordBank}
                  onChange={(v) => update(label.id, v)}
                />
              ) : (
                <Input
                  id={fieldId}
                  type="text"
                  autoComplete="off"
                  maxLength={SHORT_TEXT_LIMIT}
                  className={FIELD_SIZE}
                  value={value}
                  onChange={(e) => update(label.id, e.target.value)}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

type Segment = { key: string; kind: "text"; text: string } | { key: string; kind: "blank"; id: string; label: string };

function promptSegments(prompt: string): Segment[] {
  let blankNumber = 0;
  return prompt.split(/\[\[([^\]]+)\]\]/).map((piece, position) => {
    if (position % 2 === 0) return { key: `text-${position}`, kind: "text", text: piece };
    blankNumber += 1;
    return { key: `blank-${piece}`, kind: "blank", id: piece, label: `Gap ${blankNumber}` };
  });
}

export function FillInBlanks({ question, answer, onChange }: Props<"fill_in_blanks">) {
  const update = (id: string, text: string) =>
    onChange({ type: "fill_in_blanks", blanks: setPart(answer?.blanks ?? [], id, text) });
  return (
    <div className="grid gap-3">
      <Hint>{question.wordBank ? "Choose a word for each gap." : "Type a word or phrase in each gap."}</Hint>
      {question.wordBank && (
        <ul className="flex flex-wrap gap-2" aria-label="Word bank">
          {question.wordBank.map((word) => (
            <li key={word} className="rounded-full bg-muted px-3 py-1 text-sm">
              {word}
            </li>
          ))}
        </ul>
      )}
      <div className="text-lg leading-[3.25rem]">
        {promptSegments(question.prompt).map((segment) => {
          if (segment.kind === "text") return <Fragment key={segment.key}>{segment.text}</Fragment>;
          const value = partText(answer?.blanks, segment.id);
          return question.wordBank ? (
            <WordBankSelect
              key={segment.key}
              id={`${question.id}-${segment.id}`}
              label={segment.label}
              value={value}
              wordBank={question.wordBank}
              onChange={(v) => update(segment.id, v)}
              className="mx-1 inline-block align-baseline"
            />
          ) : (
            <Input
              key={segment.key}
              aria-label={segment.label}
              type="text"
              autoComplete="off"
              maxLength={SHORT_TEXT_LIMIT}
              className={cn(FIELD_SIZE, "mx-1 inline-block w-44 align-baseline")}
              value={value}
              onChange={(e) => update(segment.id, e.target.value)}
            />
          );
        })}
      </div>
    </div>
  );
}

const MIN_HEIGHT = { short: "min-h-28", long: "min-h-56", essay: "min-h-96" } as const;

export function Descriptive({ question, answer, onChange }: Props<"descriptive">) {
  const text = answer?.kind === "text" ? answer.text : "";
  const limit = DESCRIPTIVE_LIMITS[question.length];
  const words = countWords(text);
  const range = question.suggestedWordRange;
  const inputId = `${question.id}-answer`;
  return (
    <div className="grid gap-2">
      <label htmlFor={inputId} className="text-sm font-medium">
        Your answer
        {range && (
          <span className="font-normal text-muted-foreground">
            {" "}
            (suggested {range.min}–{range.max} words)
          </span>
        )}
      </label>
      <Textarea
        id={inputId}
        maxLength={limit}
        className={cn("resize-y px-3 text-base leading-relaxed md:text-base", MIN_HEIGHT[question.length])}
        value={text}
        onChange={(e) => onChange({ type: "descriptive", kind: "text", text: e.target.value })}
      />
      <div className="flex items-center justify-between">
        <span
          className={`text-xs ${range && words > 0 && (words < range.min || words > range.max) ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}
        >
          {words} {words === 1 ? "word" : "words"}
        </span>
        <Counter current={text.length} limit={limit} unit="characters" />
      </div>
    </div>
  );
}
