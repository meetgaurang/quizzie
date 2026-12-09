import type { AccountSettings } from "@quizzie/contract";
import { type ReactNode, useState } from "react";
import { SettingSelect } from "@/components/setting-select";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { errorText, saveSettings } from "@/lib/api";
import { DESCRIPTIVE_EVALUATION_LABELS, RESULT_VISIBILITY_LABELS, SHORT_ANSWER_EVALUATION_LABELS } from "@/lib/labels";

type Props = { settings: AccountSettings; onSaved: () => Promise<void> };

const UPLOAD_LABELS = { allowed: "Allowed", not_allowed: "Not allowed" };
const POINTS_LABELS = { shown: "Shown", hidden: "Hidden" };

function SettingsCard({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">{children}</CardContent>
    </Card>
  );
}

export function SettingsForm({ settings, onSaved }: Props) {
  const [draft, setDraft] = useState(settings);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ kind: "saved" | "error"; text: string } | null>(null);
  const changed =
    draft.resultVisibility !== settings.resultVisibility ||
    draft.shortAnswerEvaluationDefault !== settings.shortAnswerEvaluationDefault ||
    draft.descriptiveEvaluationDefault !== settings.descriptiveEvaluationDefault ||
    draft.allowAnswerUpload !== settings.allowAnswerUpload ||
    draft.showQuestionPoints !== settings.showQuestionPoints;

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
    <div className="flex flex-col gap-6">
      <SettingsCard title="Taking a quiz" description="What children see and can do while they answer.">
        <SettingSelect
          id="showQuestionPoints"
          label="Points on each question"
          hint="Whether children see what each question is worth."
          labels={POINTS_LABELS}
          value={draft.showQuestionPoints ? "shown" : "hidden"}
          onChange={(value) => update({ showQuestionPoints: value === "shown" })}
        />
        <SettingSelect
          id="allowAnswerUpload"
          label="Photo answers"
          hint="Whether children can answer written questions with a photo of their work."
          labels={UPLOAD_LABELS}
          value={draft.allowAnswerUpload ? "allowed" : "not_allowed"}
          onChange={(value) => update({ allowAnswerUpload: value === "allowed" })}
        />
      </SettingsCard>
      <SettingsCard title="Marking" description="How answers are marked in new quizzes.">
        <SettingSelect
          id="shortAnswerEvaluationDefault"
          label="Short answers, labels and blanks"
          labels={SHORT_ANSWER_EVALUATION_LABELS}
          value={draft.shortAnswerEvaluationDefault}
          onChange={(shortAnswerEvaluationDefault) => update({ shortAnswerEvaluationDefault })}
        />
        <SettingSelect
          id="descriptiveEvaluationDefault"
          label="Written answers"
          labels={DESCRIPTIVE_EVALUATION_LABELS}
          value={draft.descriptiveEvaluationDefault}
          onChange={(descriptiveEvaluationDefault) => update({ descriptiveEvaluationDefault })}
        />
      </SettingsCard>
      <SettingsCard title="Results" description="What children see after they finish a quiz.">
        <SettingSelect
          id="resultVisibility"
          label="What children see"
          labels={RESULT_VISIBILITY_LABELS}
          value={draft.resultVisibility}
          onChange={(resultVisibility) => update({ resultVisibility })}
        />
      </SettingsCard>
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
