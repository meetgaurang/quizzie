import { SparklesIcon } from "lucide-react";
import type { ReactNode } from "react";

export function ChildShell({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
        <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <SparklesIcon className="size-4" />
        </span>
        <span className="font-heading font-semibold">Quizzie</span>
        {actions && <span className="ml-auto">{actions}</span>}
      </header>
      {children}
    </div>
  );
}

export function ChildMessage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-3 px-6 py-10 text-center">
      <h1 className="font-heading text-2xl font-semibold text-balance">{title}</h1>
      <div className="flex flex-col items-center gap-4 text-muted-foreground">{children}</div>
    </main>
  );
}
