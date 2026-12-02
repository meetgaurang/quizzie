import type { Choice, Question, Quiz, QuizContext, QuizImage } from "./schema";

export type ViewChoice = Choice;

type ViewCommon = {
  id: string;
  number: number;
  prompt: string;
  contextId: string | null;
  image: QuizImage | null;
  points: number;
};

export type ViewQuestion =
  | (ViewCommon & { type: "single_choice"; options: ViewChoice[] })
  | (ViewCommon & { type: "multi_select"; options: ViewChoice[] })
  | (ViewCommon & { type: "true_false" })
  | (ViewCommon & { type: "short_answer" })
  | (ViewCommon & { type: "matching"; leftItems: ViewChoice[]; rightItems: ViewChoice[] })
  | (ViewCommon & { type: "ordering"; items: ViewChoice[] })
  | (ViewCommon & {
      type: "diagram_labelling";
      image: QuizImage;
      labels: { id: string; marker: string }[];
      wordBank: string[] | null;
    })
  | (ViewCommon & { type: "fill_in_blanks"; blanks: { id: string }[]; wordBank: string[] | null })
  | (ViewCommon & {
      type: "descriptive";
      length: "short" | "long" | "essay";
      suggestedWordRange: { min: number; max: number } | null;
    });

export type ViewQuestionOf<T extends ViewQuestion["type"]> = Extract<ViewQuestion, { type: T }>;

export type QuizView = {
  quizId: string;
  quizVersion: number;
  title: string;
  contexts: QuizContext[];
  questions: ViewQuestion[];
};

function choices(items: Choice[]): ViewChoice[] {
  return items.map((item) => ({ id: item.id, text: item.text, image: item.image }));
}

function displayOrder(items: Choice[], correctOrder: string[]): Choice[] {
  const alreadyCorrect = items.every((item, index) => item.id === correctOrder[index]);
  return alreadyCorrect ? [...items].reverse() : items;
}

function toViewQuestion(q: Question, number: number): ViewQuestion {
  const common: ViewCommon = {
    id: q.id,
    number,
    prompt: q.prompt,
    contextId: q.contextId,
    image: q.image,
    points: q.points,
  };
  switch (q.type) {
    case "single_choice":
    case "multi_select":
      return { ...common, type: q.type, options: choices(q.options) };
    case "true_false":
    case "short_answer":
      return { ...common, type: q.type };
    case "matching":
      return { ...common, type: q.type, leftItems: choices(q.leftItems), rightItems: choices(q.rightItems) };
    case "ordering":
      return { ...common, type: q.type, items: choices(displayOrder(q.items, q.correctOrder)) };
    case "diagram_labelling":
      return {
        ...common,
        type: q.type,
        image: q.image,
        labels: q.labels.map((label) => ({ id: label.id, marker: label.marker })),
        wordBank: q.wordBank,
      };
    case "fill_in_blanks":
      return { ...common, type: q.type, blanks: q.blanks.map((blank) => ({ id: blank.id })), wordBank: q.wordBank };
    case "descriptive":
      return { ...common, type: q.type, length: q.length, suggestedWordRange: q.suggestedWordRange };
  }
}

export function toAnswerFreeView(quiz: Quiz): QuizView {
  return {
    quizId: quiz.quizId,
    quizVersion: quiz.quizVersion,
    title: quiz.title,
    contexts: quiz.contexts.map((c) => ({ id: c.id, title: c.title, text: c.text, image: c.image })),
    questions: quiz.questions.map((q, index) => toViewQuestion(q, index + 1)),
  };
}
