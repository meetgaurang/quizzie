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
  showPoints: boolean;
  answer: DraftAnswer | null;
  onChange: (answer: DraftAnswer | null) => void;
};

function AnswerInput({ question, answer, onChange }: Omit<Props, "showPoints">) {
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

export function QuestionView({ question, showPoints, answer, onChange }: Props) {
  const showsPromptInline = question.type === "fill_in_blanks";
  const showsImageInAnswer = question.type === "diagram_labelling";
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        {showPoints && question.points !== null && (
          <p className="text-sm text-muted-foreground">{pointsText(question.points)}</p>
        )}
        {!showsPromptInline && (
          <h2 className="whitespace-pre-line text-xl font-medium leading-snug">{question.prompt}</h2>
        )}
      </div>
      {question.image && !showsImageInAnswer && <QuizImageView image={question.image} className="w-full max-w-md" />}
      <AnswerInput key={question.id} question={question} answer={answer} onChange={onChange} />
    </div>
  );
}
