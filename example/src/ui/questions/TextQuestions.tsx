import { Fragment } from "react";
import { countWords, DESCRIPTIVE_LIMITS, SHORT_TEXT_LIMIT, type AnswerOf, type TextPart } from "../../quiz/answers";
import type { ViewQuestionOf } from "../../quiz/view";
import { Counter, fieldClass, Hint, inputClass, QuizImageView } from "../shared";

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
      <label htmlFor={inputId} className="text-sm font-medium text-slate-700">
        Your answer
      </label>
      <input
        id={inputId}
        type="text"
        autoComplete="off"
        maxLength={SHORT_TEXT_LIMIT}
        className={inputClass}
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
  className = inputClass,
}: {
  id: string;
  label: string;
  value: string;
  wordBank: string[];
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <select id={id} aria-label={label} className={className} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose a word…</option>
      {wordBank.map((word) => (
        <option key={word} value={word}>
          {word}
        </option>
      ))}
    </select>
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
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-800 text-sm font-bold text-white"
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
                <input
                  id={fieldId}
                  type="text"
                  autoComplete="off"
                  maxLength={SHORT_TEXT_LIMIT}
                  className={inputClass}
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

export function FillInBlanks({ question, answer, onChange }: Props<"fill_in_blanks">) {
  const pieces = question.prompt.split(/\[\[([^\]]+)\]\]/);
  const update = (id: string, text: string) =>
    onChange({ type: "fill_in_blanks", blanks: setPart(answer?.blanks ?? [], id, text) });
  let blankNumber = 0;
  return (
    <div className="grid gap-3">
      <Hint>{question.wordBank ? "Choose a word for each gap." : "Type a word or phrase in each gap."}</Hint>
      {question.wordBank && (
        <p className="flex flex-wrap gap-2" aria-label="Word bank">
          {question.wordBank.map((word) => (
            <span key={word} className="rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-700">
              {word}
            </span>
          ))}
        </p>
      )}
      <p className="text-lg leading-[2.6rem] text-slate-900">
        {pieces.map((piece, index) => {
          if (index % 2 === 0) return <Fragment key={index}>{piece}</Fragment>;
          blankNumber += 1;
          const label = `Gap ${blankNumber}`;
          const value = partText(answer?.blanks, piece);
          return question.wordBank ? (
            <WordBankSelect
              key={index}
              id={`${question.id}-${piece}`}
              label={label}
              value={value}
              wordBank={question.wordBank}
              onChange={(v) => update(piece, v)}
              className={`${fieldClass} mx-1 inline-block py-1 align-baseline`}
            />
          ) : (
            <input
              key={index}
              aria-label={label}
              type="text"
              autoComplete="off"
              maxLength={SHORT_TEXT_LIMIT}
              className={`${fieldClass} mx-1 inline-block w-44 py-1 align-baseline`}
              value={value}
              onChange={(e) => update(piece, e.target.value)}
            />
          );
        })}
      </p>
    </div>
  );
}

const ROWS = { short: 4, long: 9, essay: 16 } as const;

export function Descriptive({ question, answer, onChange }: Props<"descriptive">) {
  const text = answer?.text ?? "";
  const limit = DESCRIPTIVE_LIMITS[question.length];
  const words = countWords(text);
  const range = question.suggestedWordRange;
  const inputId = `${question.id}-answer`;
  return (
    <div className="grid gap-2">
      <label htmlFor={inputId} className="text-sm font-medium text-slate-700">
        Your answer
        {range && (
          <span className="font-normal text-slate-500">
            {" "}
            (suggested {range.min}–{range.max} words)
          </span>
        )}
      </label>
      <textarea
        id={inputId}
        rows={ROWS[question.length]}
        maxLength={limit}
        className={`${inputClass} resize-y leading-relaxed`}
        value={text}
        onChange={(e) => onChange({ type: "descriptive", kind: "text", text: e.target.value })}
      />
      <div className="flex items-center justify-between">
        <span className={`text-xs ${range && words > 0 && (words < range.min || words > range.max) ? "text-amber-700" : "text-slate-500"}`}>
          {words} {words === 1 ? "word" : "words"}
        </span>
        <Counter current={text.length} limit={limit} unit="characters" />
      </div>
    </div>
  );
}
