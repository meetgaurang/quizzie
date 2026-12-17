import type { AvatarColor } from "@quizzie/contract";
import type { ReactNode } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

const COLOR_CLASSES: Record<AvatarColor, string> = {
  sky: "bg-sky-200 text-sky-900 dark:bg-sky-900 dark:text-sky-100",
  violet: "bg-violet-200 text-violet-900 dark:bg-violet-900 dark:text-violet-100",
  teal: "bg-teal-200 text-teal-900 dark:bg-teal-900 dark:text-teal-100",
  orange: "bg-orange-200 text-orange-900 dark:bg-orange-900 dark:text-orange-100",
  pink: "bg-pink-200 text-pink-900 dark:bg-pink-900 dark:text-pink-100",
  lime: "bg-lime-200 text-lime-900 dark:bg-lime-900 dark:text-lime-100",
  indigo: "bg-indigo-200 text-indigo-900 dark:bg-indigo-900 dark:text-indigo-100",
  yellow: "bg-yellow-200 text-yellow-900 dark:bg-yellow-900 dark:text-yellow-100",
  cyan: "bg-cyan-200 text-cyan-900 dark:bg-cyan-900 dark:text-cyan-100",
  fuchsia: "bg-fuchsia-200 text-fuchsia-900 dark:bg-fuchsia-900 dark:text-fuchsia-100",
};

type Props = {
  name: string;
  color: AvatarColor;
  large?: boolean;
  className?: string;
  children?: ReactNode;
};

export function ChildAvatar({ name, color, large = false, className, children }: Props) {
  return (
    <Avatar className={cn(large && "size-16", className)} aria-hidden>
      <AvatarFallback className={cn("font-semibold", large && "text-2xl", COLOR_CLASSES[color])}>
        {name.trim()[0]?.toUpperCase() ?? "?"}
      </AvatarFallback>
      {children}
    </Avatar>
  );
}
