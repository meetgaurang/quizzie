import type { StoredContext } from "@quizzie/contract";
import { BookOpenIcon, ImageIcon } from "lucide-react";

type GroupableQuestion = { id: string; contextId: string | null };

export type QuestionBlock<Q extends GroupableQuestion> =
  | { kind: "question"; question: Q; number: number }
  | { kind: "group"; context: StoredContext; usedBy: number[]; items: { question: Q; number: number }[] };

export function questionBlocks<Q extends GroupableQuestion>(
  contexts: StoredContext[],
  questions: Q[],
): QuestionBlock<Q>[] {
  const blocks: QuestionBlock<Q>[] = [];
  const placed = new Set<string>();
  questions.forEach((question, index) => {
    const number = index + 1;
    const last = blocks.at(-1);
    if (last?.kind === "group" && question.contextId === last.context.id) {
      last.items.push({ question, number });
      return;
    }
    const context = contexts.find((c) => c.id === question.contextId);
    if (!context || placed.has(context.id)) {
      blocks.push({ kind: "question", question, number });
      return;
    }
    placed.add(context.id);
    const usedBy = questions.flatMap((q, i) => (q.contextId === context.id ? [i + 1] : []));
    blocks.push({ kind: "group", context, usedBy, items: [{ question, number }] });
  });
  return blocks;
}

export function usedByText(numbers: number[]): string {
  if (numbers.length === 1) return `for question ${numbers[0]}`;
  const first = numbers[0] ?? 0;
  const last = numbers.at(-1) ?? 0;
  if (last - first === numbers.length - 1) return `for questions ${first}–${last}`;
  return `for questions ${numbers.slice(0, -1).join(", ")} and ${last}`;
}

export function ContextCard({ context, usedBy }: { context: StoredContext; usedBy: number[] }) {
  const isPicture = !context.text && context.image;
  const Icon = isPicture ? ImageIcon : BookOpenIcon;
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-blue-50 p-4 dark:bg-blue-950/40">
      <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
        <Icon className="size-4" />
        {isPicture ? "Picture" : "Passage"} · {usedByText(usedBy)}
      </p>
      {context.title && <h2 className="font-semibold">{context.title}</h2>}
      {context.text && <p className="whitespace-pre-line leading-relaxed">{context.text}</p>}
      {context.image && <p className="text-sm text-muted-foreground italic">Picture: {context.image.description}</p>}
    </div>
  );
}
