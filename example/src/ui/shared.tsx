import type { ReactNode } from "react";
import type { QuestionType, QuizContext, QuizImage, QuizLevel } from "../quiz/schema";
import type { ViewChoice } from "../quiz/view";

export const TYPE_LABELS: Record<QuestionType, string> = {
  single_choice: "Single choice",
  multi_select: "Multi-select",
  true_false: "True or false",
  short_answer: "Short answer",
  matching: "Matching",
  ordering: "Ordering",
  diagram_labelling: "Diagram labelling",
  fill_in_blanks: "Fill in the blanks",
  descriptive: "Written answer",
};

export function levelText(level: QuizLevel | null): string | null {
  if (!level) return null;
  const ages = level.ages.min === level.ages.max ? `age ${level.ages.min}` : `ages ${level.ages.min}–${level.ages.max}`;
  return level.label ? `${level.label} (${ages})` : ages;
}

export function QuizImageView({ image, className = "" }: { image: QuizImage; className?: string }) {
  return (
    <img
      src={image.src}
      alt={image.description}
      className={`rounded-lg border border-slate-200 bg-white object-contain ${className}`}
    />
  );
}

export function ChoiceContent({ choice }: { choice: ViewChoice }) {
  return (
    <span className="flex items-center gap-3">
      {choice.image && <QuizImageView image={choice.image} className="h-20 w-20 shrink-0" />}
      {choice.text && <span>{choice.text}</span>}
      {!choice.text && choice.image && <span className="sr-only">{choice.image.description}</span>}
    </span>
  );
}

export function choiceLabel(choice: ViewChoice): string {
  return choice.text ?? choice.image?.description ?? choice.id;
}

export function ContextPanel({ context }: { context: QuizContext }) {
  return (
    <section className="rounded-xl border border-amber-200 bg-amber-50 p-5" aria-label={context.title ?? "Reading material"}>
      {context.title && <h2 className="text-sm font-semibold text-amber-900">{context.title}</h2>}
      {context.text && <p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-slate-800">{context.text}</p>}
      {context.image && <QuizImageView image={context.image} className="mt-3 w-full max-w-lg" />}
    </section>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return <p className="text-sm text-slate-500">{children}</p>;
}

export function optionClass(selected: boolean): string {
  return [
    "flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition",
    selected
      ? "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500"
      : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50",
  ].join(" ");
}

export const fieldClass =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 shadow-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200";

export const inputClass = `w-full ${fieldClass}`;

export function Counter({ current, limit, unit }: { current: number; limit: number; unit: string }) {
  const near = current >= limit * 0.9;
  return (
    <span className={`text-xs ${near ? "text-amber-700" : "text-slate-500"}`}>
      {current} / {limit} {unit}
    </span>
  );
}
