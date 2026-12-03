import type { AnswerOf, ViewQuestionOf } from "@quizzie/contract";
import { ChoiceContent, Hint, optionClass } from "./shared";

type Props<T extends "single_choice" | "multi_select" | "true_false"> = {
  question: ViewQuestionOf<T>;
  answer: AnswerOf<T> | null;
  onChange: (answer: AnswerOf<T> | null) => void;
};

export function SingleChoice({ question, answer, onChange }: Props<"single_choice">) {
  return (
    <fieldset className="grid gap-2">
      <legend className="sr-only">Choose one answer</legend>
      <Hint>Choose one answer.</Hint>
      <div className={question.options.some((o) => o.image) ? "grid gap-2 sm:grid-cols-2" : "grid gap-2"}>
        {question.options.map((option) => {
          const selected = answer?.optionId === option.id;
          return (
            <label key={option.id} className={optionClass(selected)}>
              <input
                type="radio"
                name={question.id}
                className="h-4 w-4 accent-primary"
                checked={selected}
                onChange={() => onChange({ type: "single_choice", optionId: option.id })}
              />
              <ChoiceContent choice={option} />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function MultiSelect({ question, answer, onChange }: Props<"multi_select">) {
  const picked = answer?.optionIds ?? [];
  const toggle = (id: string) => {
    const next = picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id];
    onChange({ type: "multi_select", optionIds: question.options.map((o) => o.id).filter((o) => next.includes(o)) });
  };
  return (
    <fieldset className="grid gap-2">
      <legend className="sr-only">Choose all answers that apply</legend>
      <Hint>Choose all the answers that apply.</Hint>
      <div className="grid gap-2">
        {question.options.map((option) => {
          const selected = picked.includes(option.id);
          return (
            <label key={option.id} className={optionClass(selected)}>
              <input
                type="checkbox"
                className="h-4 w-4 rounded accent-primary"
                checked={selected}
                onChange={() => toggle(option.id)}
              />
              <ChoiceContent choice={option} />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function TrueFalse({ answer, onChange }: Props<"true_false">) {
  const choices = [
    { value: true, label: "True" },
    { value: false, label: "False" },
  ];
  return (
    <fieldset className="grid grid-cols-2 gap-3">
      <legend className="sr-only">True or false</legend>
      {choices.map((choice) => {
        const selected = answer?.value === choice.value;
        return (
          <button
            key={choice.label}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange({ type: "true_false", value: choice.value })}
            className={`${optionClass(selected)} justify-center py-4 text-base font-medium`}
          >
            {choice.label}
          </button>
        );
      })}
    </fieldset>
  );
}
