import { answerOfType, type Answer } from "./answers";
import { markAnswer, type Marking } from "./marking";
import type { Question, Quiz, QuizContext, QuizLevel } from "./schema";

export type GradingItem = {
  questionId: string;
  question: Question;
  context: QuizContext | null;
  answer: { kind: "text"; text: string } | { kind: "parts"; parts: { id: string; text: string }[] };
};

export type AiGradingRequest = {
  contractVersion: "1";
  gradingContext: { level: QuizLevel | null };
  items: GradingItem[];
};

export type EvaluatedQuestion = {
  number: number;
  questionId: string;
  question: Question;
  context: QuizContext | null;
  answer: Answer | null;
  marking: Marking;
};

export type EvaluationFile = {
  format: "quizzie-example-attempt";
  formatVersion: 1;
  quiz: { quizId: string; quizVersion: number; title: string };
  attempt: { attemptId: string; startedAt: string; submittedAt: string };
  summary: {
    totalQuestions: number;
    maxScore: number;
    pointsAwardedSoFar: number;
    questionsAwaitingAi: number;
    questionsAwaitingParent: number;
    unanswered: number;
  };
  questions: EvaluatedQuestion[];
  aiGradingRequest: AiGradingRequest | null;
};

function gradingItemFor({ question, context, answer, marking }: EvaluatedQuestion): GradingItem | null {
  if (marking.status !== "needs_ai") return null;
  const base = { questionId: question.id, question, context };
  switch (question.type) {
    case "short_answer":
      return { ...base, answer: { kind: "text", text: answerOfType(answer, "short_answer")?.text ?? "" } };
    case "descriptive":
      return { ...base, answer: { kind: "text", text: answerOfType(answer, "descriptive")?.text ?? "" } };
    case "diagram_labelling":
    case "fill_in_blanks": {
      const given =
        question.type === "diagram_labelling"
          ? (answerOfType(answer, "diagram_labelling")?.labels ?? [])
          : (answerOfType(answer, "fill_in_blanks")?.blanks ?? []);
      const pendingIds = new Set((marking.parts ?? []).filter((p) => p.correct === null).map((p) => p.id));
      return { ...base, answer: { kind: "parts", parts: given.filter((part) => pendingIds.has(part.id)) } };
    }
    default:
      return null;
  }
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function buildEvaluationFile(
  quiz: Quiz,
  answers: Record<string, Answer | null>,
  startedAt: Date,
  submittedAt: Date,
  attemptId: string,
): EvaluationFile {
  const questions = quiz.questions.map((question, index): EvaluatedQuestion => {
    const answer = answers[question.id] ?? null;
    const context = quiz.contexts.find((c) => c.id === question.contextId) ?? null;
    const marking = markAnswer(question, answer);
    return {
      number: index + 1,
      questionId: question.id,
      question,
      context,
      answer,
      marking,
    };
  });
  const items = questions.map(gradingItemFor).filter((item): item is GradingItem => item !== null);

  return {
    format: "quizzie-example-attempt",
    formatVersion: 1,
    quiz: { quizId: quiz.quizId, quizVersion: quiz.quizVersion, title: quiz.title },
    attempt: { attemptId, startedAt: startedAt.toISOString(), submittedAt: submittedAt.toISOString() },
    summary: {
      totalQuestions: questions.length,
      maxScore: round2(questions.reduce((sum, q) => sum + q.marking.maxPoints, 0)),
      pointsAwardedSoFar: round2(questions.reduce((sum, q) => sum + (q.marking.pointsAwarded ?? 0), 0)),
      questionsAwaitingAi: questions.filter((q) => q.marking.status === "needs_ai").length,
      questionsAwaitingParent: questions.filter((q) => q.marking.status === "needs_parent").length,
      unanswered: questions.filter((q) => q.answer === null).length,
    },
    questions,
    aiGradingRequest: items.length > 0 ? { contractVersion: "1", gradingContext: { level: quiz.level }, items } : null,
  };
}

export function evaluationFileName(file: EvaluationFile): string {
  const stamp = file.attempt.submittedAt.replace(/\.\d+Z$/, "Z").replace(/:/g, "-");
  return `attempt-${file.quiz.quizId}-${stamp}.json`;
}
