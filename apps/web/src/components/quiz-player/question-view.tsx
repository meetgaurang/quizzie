import type { Answer, AnswerOf, AnswerType, ViewQuestion } from "@quizzie/contract";
import { pointsText } from "@/lib/quiz-labels";
import { MultiSelect, SingleChoice, TrueFalse } from "./choice-questions";
import { Matching } from "./matching";
import { Ordering } from "./ordering";
import { QuizImageView } from "./shared";
import { Descriptive, DiagramLabelling, FillInBlanks, ShortAnswer } from "./text-questions";

export type DraftAnswer = Answer;

function answerOfType<T extends AnswerType>(answer: DraftAnswer | null, type: T): AnswerOf<T> | null {
  return answer && answer.type === type ? (answer as AnswerOf<T>) : null;
}

type Props = {
  question: ViewQuestion;
  number: number;
  showPoints: boolean;
  answer: DraftAnswer | null;
  onChange: (answer: DraftAnswer | null) => void;
};

function AnswerInput({ question, answer, onChange }: Omit<Props, "number" | "showPoints">) {
  switch (question.type) {
    case "single_choice":
      return <SingleChoice question={question} answer={answerOfType(answer, question.type)} onChange={onChange} />;
    case "multi_select":
      return <MultiSelect question={question} answer={answerOfType(answer, question.type)} onChange={onChange} />;
    case "true_false":
      return <TrueFalse question={question} answer={answerOfType(answer, question.type)} onChange={onChange} />;
    case "short_answer":
      return <ShortAnswer question={question} answer={answerOfType(answer, question.type)} onChange={onChange} />;
    case "matching":
      return <Matching question={question} answer={answerOfType(answer, question.type)} onChange={onChange} />;
    case "ordering":
      return <Ordering question={question} answer={answerOfType(answer, question.type)} onChange={onChange} />;
    case "diagram_labelling":
      return <DiagramLabelling question={question} answer={answerOfType(answer, question.type)} onChange={onChange} />;
    case "fill_in_blanks":
      return <FillInBlanks question={question} answer={answerOfType(answer, question.type)} onChange={onChange} />;
    case "descriptive":
      return <Descriptive question={question} answer={answerOfType(answer, question.type)} onChange={onChange} />;
  }
}

export function QuestionView({ question, number, showPoints, answer, onChange }: Props) {
  const showsPromptInline = question.type === "fill_in_blanks";
  const showsImageInAnswer = question.type === "diagram_labelling";
  return (
    <article className="rounded-xl border bg-card p-4 shadow-xs sm:p-6">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Question {number}
        {showPoints && ` · ${pointsText(question.points)}`}
      </p>
      {!showsPromptInline && (
        <h2 className="mt-2 whitespace-pre-line text-lg font-medium leading-snug">{question.prompt}</h2>
      )}
      {question.image && !showsImageInAnswer && (
        <QuizImageView image={question.image} className="mt-4 w-full max-w-md" />
      )}
      <div className="mt-5">
        <AnswerInput key={question.id} question={question} answer={answer} onChange={onChange} />
      </div>
    </article>
  );
}
