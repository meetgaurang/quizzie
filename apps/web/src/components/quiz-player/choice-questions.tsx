import type { AnswerOf, ViewQuestionOf } from "@quizzie/contract";
import { type ReactNode, useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";
import { ChoiceContent, Hint } from "./shared";

type Props<T extends "single_choice" | "multi_select" | "true_false"> = {
  question: ViewQuestionOf<T>;
  answer: AnswerOf<T> | null;
  onChange: (answer: AnswerOf<T> | null) => void;
};

function ChoiceCard({
  className,
  control,
  children,
}: {
  className?: string;
  control: (labelId: string) => ReactNode;
  children: ReactNode;
}) {
  const labelId = useId();
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: children always hold a Base UI Radio or Checkbox, which renders the input
    <label
      className={cn(
        "flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border bg-card p-4 text-base transition-colors hover:bg-muted/50",
        "has-data-checked:border-primary has-data-checked:bg-primary/5 has-data-checked:ring-1 has-data-checked:ring-primary",
        "has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
        className,
      )}
    >
      {control(labelId)}
      <span id={labelId}>{children}</span>
    </label>
  );
}

export function SingleChoice({ question, answer, onChange }: Props<"single_choice">) {
  return (
    <div className="grid gap-2">
      <Hint>Choose one answer.</Hint>
      <RadioGroup
        aria-label="Choose one answer"
        value={answer?.optionId ?? null}
        onValueChange={(value) => onChange({ type: "single_choice", optionId: String(value) })}
        className={question.options.some((o) => o.image) ? "sm:grid-cols-2" : undefined}
      >
        {question.options.map((option) => (
          <ChoiceCard
            key={option.id}
            control={(labelId) => <RadioGroupItem value={option.id} aria-labelledby={labelId} className="size-5" />}
          >
            <ChoiceContent choice={option} />
          </ChoiceCard>
        ))}
      </RadioGroup>
    </div>
  );
}

export function MultiSelect({ question, answer, onChange }: Props<"multi_select">) {
  const picked = answer?.optionIds ?? [];
  const toggle = (id: string, checked: boolean) => {
    const next = checked ? [...picked, id] : picked.filter((p) => p !== id);
    onChange({ type: "multi_select", optionIds: question.options.map((o) => o.id).filter((o) => next.includes(o)) });
  };
  return (
    <fieldset className="grid gap-2">
      <legend className="sr-only">Choose all answers that apply</legend>
      <Hint>Choose all the answers that apply.</Hint>
      {question.options.map((option) => (
        <ChoiceCard
          key={option.id}
          control={(labelId) => (
            <Checkbox
              aria-labelledby={labelId}
              className="size-5"
              checked={picked.includes(option.id)}
              onCheckedChange={(checked) => toggle(option.id, checked)}
            />
          )}
        >
          <ChoiceContent choice={option} />
        </ChoiceCard>
      ))}
    </fieldset>
  );
}

export function TrueFalse({ answer, onChange }: Props<"true_false">) {
  const value = answer ? String(answer.value) : null;
  return (
    <RadioGroup
      aria-label="True or false"
      value={value}
      onValueChange={(next) => onChange({ type: "true_false", value: next === "true" })}
      className="grid-cols-2 gap-3"
    >
      {["true", "false"].map((choice) => (
        <ChoiceCard
          key={choice}
          className="justify-center text-lg font-medium"
          control={(labelId) => <RadioGroupItem value={choice} aria-labelledby={labelId} className="size-5" />}
        >
          {choice === "true" ? "True" : "False"}
        </ChoiceCard>
      ))}
    </RadioGroup>
  );
}
