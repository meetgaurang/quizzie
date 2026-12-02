import { answerOfType, type Answer } from "../quiz/answers";
import type { ViewQuestion } from "../quiz/view";
import { MultiSelect, SingleChoice, TrueFalse } from "./questions/ChoiceQuestions";
import { Matching } from "./questions/Matching";
import { Ordering } from "./questions/Ordering";
import { Descriptive, DiagramLabelling, FillInBlanks, ShortAnswer } from "./questions/TextQuestions";
import { QuizImageView, TYPE_LABELS } from "./shared";

type Props = {
  question: ViewQuestion;
  answer: Answer | null;
  onChange: (answer: Answer | null) => void;
};

function AnswerInput({ question, answer, onChange }: Props) {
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

export function QuestionView({ question, answer, onChange }: Props) {
  const showsPromptInline = question.type === "fill_in_blanks";
  const showsImageInAnswer = question.type === "diagram_labelling";
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
        Question {question.number} · {TYPE_LABELS[question.type]} · {question.points}{" "}
        {question.points === 1 ? "point" : "points"}
      </p>
      {!showsPromptInline && (
        <h2 className="mt-2 whitespace-pre-line text-lg font-medium leading-snug text-slate-900">{question.prompt}</h2>
      )}
      {question.image && !showsImageInAnswer && <QuizImageView image={question.image} className="mt-4 w-full max-w-md" />}
      <div className="mt-5">
        <AnswerInput key={question.id} question={question} answer={answer} onChange={onChange} />
      </div>
    </article>
  );
}
