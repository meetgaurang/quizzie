import type { AccountSettings, ParentQuiz, QuizSettings } from "@quizzie/contract";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { errorText, saveQuizSettings } from "@/lib/api";
import { EVALUATION_LABELS, RESULT_VISIBILITY_LABELS } from "@/lib/labels";

const ACCOUNT = "account";
const UPLOAD_LABELS = { true: "Allowed", false: "Not allowed" };

type Props = { quiz: ParentQuiz; accountSettings: AccountSettings; onSaved: () => Promise<void> };

function OverrideSelect({
  id,
  label,
  labels,
  accountValue,
  value,
  onChange,
}: {
  id: string;
  label: string;
  labels: Record<string, string>;
  accountValue: string;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const items = [
    { value: ACCOUNT, label: `Account setting: ${labels[accountValue]}` },
    ...Object.entries(labels).map(([key, text]) => ({ value: key, label: text })),
  ];
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select items={items} value={value ?? ACCOUNT} onValueChange={(next) => onChange(next === ACCOUNT ? null : next)}>
        <SelectTrigger id={id} className="w-full sm:w-96">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function QuizSettingsForm({ quiz, accountSettings, onSaved }: Props) {
  const [draft, setDraft] = useState<QuizSettings>(quiz.settings);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ kind: "saved" | "error"; text: string } | null>(null);
  const changed = JSON.stringify(draft) !== JSON.stringify(quiz.settings);

  function update(change: Partial<QuizSettings>) {
    setDraft((current) => ({ ...current, ...change }));
    setMessage(null);
  }

  async function save() {
    setPending(true);
    setMessage(null);
    try {
      await saveQuizSettings(quiz.quizId, draft);
      await onSaved();
      setMessage({ kind: "saved", text: "Settings saved." });
    } catch (caught) {
      setMessage({ kind: "error", text: errorText(caught) });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <OverrideSelect
        id="quiz-result-visibility"
        label="What children see after this quiz"
        labels={RESULT_VISIBILITY_LABELS}
        accountValue={accountSettings.resultVisibility}
        value={draft.resultVisibility}
        onChange={(value) => update({ resultVisibility: value as QuizSettings["resultVisibility"] })}
      />
      <OverrideSelect
        id="quiz-descriptive-default"
        label="Written questions added from now on"
        labels={EVALUATION_LABELS}
        accountValue={accountSettings.descriptiveEvaluationDefault}
        value={draft.descriptiveEvaluationDefault}
        onChange={(value) =>
          update({ descriptiveEvaluationDefault: value as QuizSettings["descriptiveEvaluationDefault"] })
        }
      />
      <OverrideSelect
        id="quiz-answer-upload"
        label="Photo answers"
        labels={UPLOAD_LABELS}
        accountValue={String(accountSettings.allowAnswerUpload)}
        value={draft.allowAnswerUpload === null ? null : String(draft.allowAnswerUpload)}
        onChange={(value) => update({ allowAnswerUpload: value === null ? null : value === "true" })}
      />
      <div className="flex items-center gap-3">
        <Button variant="outline" onClick={() => void save()} disabled={!changed || pending}>
          {pending ? "Saving…" : "Save settings"}
        </Button>
        {message && (
          <p
            role={message.kind === "error" ? "alert" : "status"}
            className={message.kind === "error" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
          >
            {message.text}
          </p>
        )}
      </div>
    </div>
  );
}
