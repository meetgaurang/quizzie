import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { whenText } from "@/lib/quiz-labels";

export type AttemptOption = { attemptId: string; submittedAt: string; status: string };

type Props = {
  options: AttemptOption[];
  shownId: string;
  timeZone: string | null;
  onPick: (attemptId: string) => void;
};

export function AttemptPicker({ options, shownId, timeZone, onPick }: Props) {
  return (
    <div className="flex items-center gap-2 sm:shrink-0">
      <label htmlFor="attempt" className="shrink-0 text-sm font-medium">
        Attempt
      </label>
      <NativeSelect
        id="attempt"
        size="lg"
        className="min-w-0 flex-1 sm:w-fit sm:flex-none"
        value={shownId}
        onChange={(event) => onPick(event.target.value)}
      >
        {options.map((option, index) => {
          const when = whenText(option.submittedAt, timeZone);
          const latest = index === 0 ? " (latest)" : "";
          return (
            <NativeSelectOption key={option.attemptId} value={option.attemptId}>
              {`${when.day}, ${when.time}${latest} · ${option.status}`}
            </NativeSelectOption>
          );
        })}
      </NativeSelect>
    </div>
  );
}
