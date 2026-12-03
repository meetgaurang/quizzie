import type { ViewChoice, ViewContext, ViewImage } from "@quizzie/contract";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function QuizImageView({ image, className }: { image: ViewImage; className?: string }) {
  return (
    <img
      src={image.url}
      alt={image.description}
      className={cn("rounded-lg border bg-white object-contain", className)}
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

export function ContextPanel({ context }: { context: ViewContext }) {
  return (
    <section
      className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/40"
      aria-label={context.title ?? "Reading material"}
    >
      {context.title && <h2 className="text-sm font-semibold">{context.title}</h2>}
      {context.text && <p className="mt-2 whitespace-pre-line leading-relaxed">{context.text}</p>}
      {context.image && <QuizImageView image={context.image} className="mt-3 w-full max-w-lg" />}
    </section>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

export function optionClass(selected: boolean): string {
  return cn(
    "flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-left transition-colors",
    selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/50",
  );
}

export const fieldClass =
  "rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30";

export const inputClass = `w-full ${fieldClass}`;

export function Counter({ current, limit, unit }: { current: number; limit: number; unit: string }) {
  return (
    <span
      className={cn("text-xs", current >= limit * 0.9 ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}
    >
      {current} / {limit} {unit}
    </span>
  );
}
