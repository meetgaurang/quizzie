import type { AnswerOf, ViewQuestionOf } from "@quizzie/contract";
import { ChoiceContent, choiceLabel, Hint, inputClass } from "./shared";

type Props = {
  question: ViewQuestionOf<"matching">;
  answer: AnswerOf<"matching"> | null;
  onChange: (answer: AnswerOf<"matching"> | null) => void;
};

export function Matching({ question, answer, onChange }: Props) {
  const pairs = answer?.pairs ?? [];
  const choose = (leftId: string, rightId: string) => {
    const others = pairs.filter((p) => p.leftId !== leftId);
    onChange({ type: "matching", pairs: rightId === "" ? others : [...others, { leftId, rightId }] });
  };
  return (
    <div className="grid gap-3">
      <Hint>Choose the matching answer for each item. An answer can be left over.</Hint>
      <ul className="grid gap-3">
        {question.leftItems.map((left) => {
          const selectId = `${question.id}-${left.id}`;
          const current = pairs.find((p) => p.leftId === left.id)?.rightId ?? "";
          return (
            <li
              key={left.id}
              className="grid items-center gap-2 rounded-lg border  bg-card p-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] sm:gap-4"
            >
              <label htmlFor={selectId} className="font-medium">
                <ChoiceContent choice={left} />
              </label>
              <select
                id={selectId}
                className={inputClass}
                value={current}
                onChange={(e) => choose(left.id, e.target.value)}
              >
                <option value="">Choose a match…</option>
                {question.rightItems.map((right) => (
                  <option key={right.id} value={right.id}>
                    {choiceLabel(right)}
                  </option>
                ))}
              </select>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
