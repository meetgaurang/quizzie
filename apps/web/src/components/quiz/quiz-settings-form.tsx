import type { AccountSettings, ParentQuiz, QuestionType, QuizSettings } from "@quizzie/contract";
import { type ReactNode, useState } from "react";
import { SettingSelect } from "@/components/setting-select";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { errorText, saveQuizSettings } from "@/lib/api";
import { DESCRIPTIVE_EVALUATION_LABELS, RESULT_VISIBILITY_LABELS, SHORT_ANSWER_EVALUATION_LABELS } from "@/lib/labels";
import { useConfirmEdit } from "./started-quiz-edits";

const ACCOUNT = "account";
const UPLOAD_LABELS = { true: "Allowed", false: "Not allowed" };
const POINTS_LABELS = { true: "Shown", false: "Hidden" };
const SHORT_ANSWER_TYPES: QuestionType[] = ["short_answer", "diagram_labelling", "fill_in_blanks"];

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

function SettingsSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4 border-t pt-5 first:border-t-0 first:pt-0">
      <div className="flex flex-col gap-1">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

export function QuizSettingsForm({ quiz, accountSettings, onSaved }: Props) {
  const [draft, setDraft] = useState<QuizSettings>(quiz.settings);
  const [pending, setPending] = useState(false);
  const confirmEdit = useConfirmEdit();
  const [message, setMessage] = useState<{ kind: "saved" | "error"; text: string } | null>(null);
  const changed = JSON.stringify(draft) !== JSON.stringify(quiz.settings);
  const hasShortAnswers = quiz.questions.some((q) => SHORT_ANSWER_TYPES.includes(q.type));
  const hasWritten = quiz.questions.some((q) => q.type === "descriptive");

  function update(change: Partial<QuizSettings>) {
    setDraft((current) => ({ ...current, ...change }));
    setMessage(null);
  }

  async function save() {
    const markingChanged =
      draft.shortAnswerEvaluation !== quiz.settings.shortAnswerEvaluation ||
      draft.descriptiveEvaluation !== quiz.settings.descriptiveEvaluation;
    if (markingChanged && !(await confirmEdit())) return;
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
    <div className="flex flex-col gap-6">
      <SettingsSection title="Taking this quiz">
        <OverrideSelect
          id="quiz-show-points"
          label="Points on each question"
          labels={POINTS_LABELS}
          accountValue={String(accountSettings.showQuestionPoints)}
          value={draft.showQuestionPoints === null ? null : String(draft.showQuestionPoints)}
          onChange={(value) => update({ showQuestionPoints: value === null ? null : value === "true" })}
        />
        <OverrideSelect
          id="quiz-answer-upload"
          label="Photo answers"
          labels={UPLOAD_LABELS}
          accountValue={String(accountSettings.allowAnswerUpload)}
          value={draft.allowAnswerUpload === null ? null : String(draft.allowAnswerUpload)}
          onChange={(value) => update({ allowAnswerUpload: value === null ? null : value === "true" })}
        />
      </SettingsSection>
      {(hasShortAnswers || hasWritten) && (
        <SettingsSection title="Marking" description="Changing how answers are marked makes a new version of the quiz.">
          {hasShortAnswers && (
            <SettingSelect
              id="quiz-short-answer-evaluation"
              label="Short answers, labels and blanks"
              labels={SHORT_ANSWER_EVALUATION_LABELS}
              value={draft.shortAnswerEvaluation}
              onChange={(shortAnswerEvaluation) => update({ shortAnswerEvaluation })}
              className="w-full sm:w-96"
            />
          )}
          {hasWritten && (
            <SettingSelect
              id="quiz-descriptive-evaluation"
              label="Written answers"
              labels={DESCRIPTIVE_EVALUATION_LABELS}
              value={draft.descriptiveEvaluation}
              onChange={(descriptiveEvaluation) => update({ descriptiveEvaluation })}
              className="w-full sm:w-96"
            />
          )}
        </SettingsSection>
      )}
      <SettingsSection title="Results">
        <OverrideSelect
          id="quiz-result-visibility"
          label="What children see after this quiz"
          labels={RESULT_VISIBILITY_LABELS}
          accountValue={accountSettings.resultVisibility}
          value={draft.resultVisibility}
          onChange={(value) => update({ resultVisibility: value as QuizSettings["resultVisibility"] })}
        />
      </SettingsSection>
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
