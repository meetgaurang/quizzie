import type { QuizStatus } from "@quizzie/contract";
import { Badge } from "@/components/ui/badge";

export function QuizStatusBadge({ status }: { status: QuizStatus }) {
  return status === "published" ? (
    <Badge className="bg-emerald-600 text-white dark:bg-emerald-500/20 dark:text-emerald-300">Published</Badge>
  ) : (
    <Badge variant="outline" className="border-amber-400 text-amber-800 dark:text-amber-300">
      Draft
    </Badge>
  );
}
