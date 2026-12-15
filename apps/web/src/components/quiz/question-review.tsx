import { blankIdsInPrompt, type ParentQuiz, type StoredQuestion } from "@quizzie/contract";
import { CheckIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorText, saveQuestionPoints } from "@/lib/api";
import { ANSWER_BASIS_LABELS, pointsText, TYPE_LABELS } from "@/lib/quiz-labels";
import { AnswerEditor, type EditableQuestion } from "./answer-editor";
import { useConfirmEdit } from "./started-quiz-edits";

type Props = {
  quiz: ParentQuiz;
  question: StoredQuestion;
  number: number;
  grouped?: boolean;
  onSaved: () => Promise<void>;
};

function choiceText(choice: { id: string; text: string | null; image: { description: string } | null }) {
  return choice.text ?? choice.image?.description ?? choice.id;
}

function Correct({ correct, children }: { correct: boolean; children: ReactNode }) {
  return (
    <li className={correct ? "flex items-start gap-2 font-medium" : "flex items-start gap-2 text-muted-foreground"}>
      <span className="mt-0.5 size-4 shrink-0">{correct && <CheckIcon className="size-4 text-primary" />}</span>
      <span>{children}</span>
      {correct && <span className="sr-only">(correct)</span>}
    </li>
  );
}

function Accepted({ answers }: { answers: string[] | null }) {
  return answers ? <span>{answers.join(" · ")}</span> : <span className="text-muted-foreground">No answer yet</span>;
}

function promptWithGaps(prompt: string): string {
  const ids = blankIdsInPrompt(prompt);
  return prompt.replace(/\[\[([^\]]*)\]\]/g, (_, id: string) => `____ (${ids.indexOf(id) + 1})`);
}

function AnswerDetails({ question }: { question: StoredQuestion }) {
  switch (question.type) {
    case "single_choice":
      return (
        <ul className="flex flex-col gap-1">
          {question.options.map((option) => (
            <Correct key={option.id} correct={option.id === question.correctOptionId}>
              {choiceText(option)}
            </Correct>
          ))}
        </ul>
      );
    case "multi_select":
      return (
        <ul className="flex flex-col gap-1">
          {question.options.map((option) => (
            <Correct key={option.id} correct={question.correctOptionIds?.includes(option.id) ?? false}>
              {choiceText(option)}
            </Correct>
          ))}
        </ul>
      );
    case "true_false":
      return (
        <p>
          Answer:{" "}
          {question.correctAnswer === null ? (
            <span className="text-muted-foreground">No answer yet</span>
          ) : (
            <strong>{question.correctAnswer ? "True" : "False"}</strong>
          )}
        </p>
      );
    case "short_answer":
      return (
        <p>
          Accepted answers: <Accepted answers={question.acceptedAnswers} />
        </p>
      );
    case "matching": {
      const right = new Map(question.rightItems.map((item) => [item.id, choiceText(item)]));
      const pairs = new Map(question.correctPairs?.map((pair) => [pair.leftId, pair.rightId]));
      const unused = question.rightItems.filter((item) => ![...pairs.values()].includes(item.id));
      return (
        <div className="flex flex-col gap-2">
          <ul className="flex flex-col gap-1">
            {question.leftItems.map((item) => {
              const match = pairs.get(item.id);
              return (
                <li key={item.id}>
                  {choiceText(item)} →{" "}
                  {match ? (
                    <strong>{right.get(match)}</strong>
                  ) : (
                    <span className="text-muted-foreground">No answer yet</span>
                  )}
                </li>
              );
            })}
          </ul>
          {question.correctPairs && unused.length > 0 && (
            <p className="text-muted-foreground">Left over: {unused.map(choiceText).join(" · ")}</p>
          )}
        </div>
      );
    }
    case "ordering": {
      const items = new Map(question.items.map((item) => [item.id, choiceText(item)]));
      return question.correctOrder ? (
        <ol className="list-decimal pl-5">
          {question.correctOrder.map((id) => (
            <li key={id}>{items.get(id)}</li>
          ))}
        </ol>
      ) : (
        <p className="text-muted-foreground">No answer yet. Items: {[...items.values()].join(" · ")}</p>
      );
    }
    case "diagram_labelling":
      return (
        <ul className="flex flex-col gap-1">
          {question.labels.map((label) => (
            <li key={label.id}>
              <strong>{label.marker}</strong>: <Accepted answers={label.acceptedAnswers} />
            </li>
          ))}
        </ul>
      );
    case "fill_in_blanks":
      return (
        <div className="flex flex-col gap-2">
          <ol className="list-decimal pl-5">
            {question.blanks.map((blank) => (
              <li key={blank.id}>
                <Accepted answers={blank.acceptedAnswers} />
              </li>
            ))}
          </ol>
          {question.wordBank && <p className="text-muted-foreground">Word bank: {question.wordBank.join(" · ")}</p>}
        </div>
      );
    case "descriptive":
      return (
        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground">
            {question.length === "essay" ? "Essay" : question.length === "long" ? "Long answer" : "Short answer"}
            {question.suggestedWordRange &&
              `, about ${question.suggestedWordRange.min}–${question.suggestedWordRange.max} words`}
          </p>
          {question.rubric ? (
            <table className="w-full text-left text-sm">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="pb-1 font-medium">Criterion</th>
                  <th className="pb-1 text-right font-medium">Points</th>
                </tr>
              </thead>
              <tbody>
                {question.rubric.map((criterion) => (
                  <tr key={criterion.criterion} className="border-t align-top">
                    <td className="py-1.5 pr-3">
                      <span className="font-medium">{criterion.criterion}</span>
                      <span className="block text-muted-foreground">{criterion.description}</span>
                    </td>
                    <td className="py-1.5 text-right">{criterion.maxPoints}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-muted-foreground">No rubric yet, so it can't be graded.</p>
          )}
          {question.modelAnswer && (
            <div>
              <p className="font-medium">Model answer</p>
              <p className="whitespace-pre-line text-muted-foreground">{question.modelAnswer}</p>
            </div>
          )}
        </div>
      );
  }
}

function PointsEditor({
  quiz,
  question,
  onSaved,
}: {
  quiz: ParentQuiz;
  question: StoredQuestion;
  onSaved: () => Promise<void>;
}) {
  const [points, setPoints] = useState(question.points === null ? "" : String(question.points));
  const [pending, setPending] = useState(false);
  const confirmEdit = useConfirmEdit();
  const [error, setError] = useState<string | null>(null);
  const value = Number(points);

  async function save() {
    if (!(await confirmEdit())) return;
    setPending(true);
    setError(null);
    try {
      await saveQuestionPoints(quiz.quizId, question.id, { points: value });
      await onSaved();
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 border-t pt-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${question.id}-points`}>Points</Label>
          <Input
            id={`${question.id}-points`}
            type="number"
            min={0.5}
            max={100}
            step={0.5}
            value={points}
            onChange={(event) => setPoints(event.target.value)}
            className="w-24"
          />
        </div>
        <Button
          variant="outline"
          onClick={() => void save()}
          disabled={value === question.points || pending || !(value > 0)}
        >
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function QuestionReview({ quiz, question, number, grouped = false, onSaved }: Props) {
  const context = grouped ? undefined : quiz.contexts.find((c) => c.id === question.contextId);
  const handwritten = question.sourceRefs.some(
    (ref) => quiz.sources.find((source) => source.sourceId === ref.sourceId)?.handwriting !== "none",
  );
  const unanswered = question.answerBasis === "none";
  const [editing, setEditing] = useState(false);
  const editable: EditableQuestion | null = question.type === "diagram_labelling" ? null : question;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-sm font-medium text-muted-foreground">
          <span>
            Question {number}
            {question.sourceNumber &&
              question.sourceNumber !== String(number) &&
              ` (${question.sourceNumber} in the source)`}{" "}
            · {TYPE_LABELS[question.type]} · {pointsText(question.points)}
          </span>
          <Badge
            variant={unanswered ? "outline" : "secondary"}
            className={unanswered ? "border-amber-500 text-amber-700 dark:text-amber-400" : undefined}
          >
            {ANSWER_BASIS_LABELS[question.answerBasis]}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {context && (
          <p className="text-muted-foreground">
            Uses {context.title ? <strong>{context.title}</strong> : "the shared passage"}, shown with question{" "}
            {quiz.questions.findIndex((q) => q.contextId === context.id) + 1}.
          </p>
        )}
        <p className="whitespace-pre-line text-base">
          {question.type === "fill_in_blanks" ? promptWithGaps(question.prompt) : question.prompt}
        </p>
        {editing && editable ? (
          <AnswerEditor quiz={quiz} question={editable} onSaved={onSaved} onCancel={() => setEditing(false)} />
        ) : (
          <>
            <AnswerDetails question={question} />
            {editable && (
              <div>
                <Button variant={unanswered ? "default" : "outline"} size="sm" onClick={() => setEditing(true)}>
                  {unanswered ? "Set answer" : "Change answer"}
                </Button>
              </div>
            )}
          </>
        )}
        {question.explanation && (
          <p>
            <span className="font-medium">Explanation: </span>
            <span className="text-muted-foreground">{question.explanation}</span>
          </p>
        )}
        {handwritten && (
          <p className="text-amber-700 dark:text-amber-400">
            This question comes from handwriting. Check it closely against your file.
          </p>
        )}
        {question.type !== "descriptive" && <PointsEditor quiz={quiz} question={question} onSaved={onSaved} />}
      </CardContent>
    </Card>
  );
}
