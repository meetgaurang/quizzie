import type { AccountSettings } from "@quizzie/contract";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { errorText, saveSettings } from "@/lib/api";
import { EVALUATION_LABELS, RESULT_VISIBILITY_LABELS } from "@/lib/labels";

type Props = { settings: AccountSettings; onSaved: () => Promise<void> };

const UPLOAD_LABELS = { allowed: "Allowed", not_allowed: "Not allowed" };

function itemsFrom<T extends string>(labels: Record<T, string>) {
  return (Object.entries(labels) as [T, string][]).map(([value, label]) => ({ value, label }));
}

function SettingSelect<T extends string>({
  id,
  label,
  hint,
  labels,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  labels: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
}) {
  const items = itemsFrom(labels);
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select items={items} value={value} onValueChange={(next) => next && onChange(next)}>
        <SelectTrigger id={id} className="w-full sm:w-80">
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
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

export function SettingsForm({ settings, onSaved }: Props) {
  const [draft, setDraft] = useState(settings);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ kind: "saved" | "error"; text: string } | null>(null);
  const changed =
    draft.resultVisibility !== settings.resultVisibility ||
    draft.descriptiveEvaluationDefault !== settings.descriptiveEvaluationDefault ||
    draft.allowAnswerUpload !== settings.allowAnswerUpload;

  function update(change: Partial<AccountSettings>) {
    setDraft((current) => ({ ...current, ...change }));
    setMessage(null);
  }

  async function save() {
    setPending(true);
    setMessage(null);
    try {
      await saveSettings(draft);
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
      <SettingSelect
        id="resultVisibility"
        label="What children see after a quiz"
        hint="Each quiz can change this later."
        labels={RESULT_VISIBILITY_LABELS}
        value={draft.resultVisibility}
        onChange={(resultVisibility) => update({ resultVisibility })}
      />
      <SettingSelect
        id="descriptiveEvaluationDefault"
        label="Written answers"
        hint="How new written questions are graded. You can change it per question."
        labels={EVALUATION_LABELS}
        value={draft.descriptiveEvaluationDefault}
        onChange={(descriptiveEvaluationDefault) => update({ descriptiveEvaluationDefault })}
      />
      <SettingSelect
        id="allowAnswerUpload"
        label="Photo answers"
        hint="Whether children can answer written questions with a photo of their work."
        labels={UPLOAD_LABELS}
        value={draft.allowAnswerUpload ? "allowed" : "not_allowed"}
        onChange={(value) => update({ allowAnswerUpload: value === "allowed" })}
      />
      <div className="flex items-center gap-3">
        <Button onClick={() => void save()} disabled={pending || !changed}>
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
