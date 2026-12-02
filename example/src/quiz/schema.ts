import { z } from "zod";

const imageSchema = z.object({
  src: z.string().min(1),
  description: z.string().min(1),
});

const choiceSchema = z
  .object({
    id: z.string().min(1),
    text: z.string().min(1).nullable(),
    image: imageSchema.nullable(),
  })
  .refine((choice) => choice.text !== null || choice.image !== null, {
    message: "An option or item needs text, an image, or both",
  });

const shortTextEvaluation = z.enum(["accepted_answers_then_ai", "accepted_answers_only"]);

const common = {
  id: z.string().min(1),
  sourceNumber: z.string().nullable(),
  prompt: z.string().min(1),
  contextId: z.string().nullable(),
  image: imageSchema.nullable(),
  points: z.number().positive(),
  explanation: z.string().nullable(),
};

const textPartSchema = z.object({
  id: z.string().min(1),
  acceptedAnswers: z.array(z.string().min(1)).min(1),
});

export const questionSchema = z.discriminatedUnion("type", [
  z.object({
    ...common,
    type: z.literal("single_choice"),
    options: z.array(choiceSchema).min(2).max(8),
    correctOptionId: z.string(),
  }),
  z.object({
    ...common,
    type: z.literal("multi_select"),
    options: z.array(choiceSchema).min(2).max(8),
    correctOptionIds: z.array(z.string()).min(1),
  }),
  z.object({
    ...common,
    type: z.literal("true_false"),
    correctAnswer: z.boolean(),
  }),
  z.object({
    ...common,
    type: z.literal("short_answer"),
    evaluation: shortTextEvaluation,
    acceptedAnswers: z.array(z.string().min(1)).min(1),
  }),
  z.object({
    ...common,
    type: z.literal("matching"),
    leftItems: z.array(choiceSchema).min(2).max(10),
    rightItems: z.array(choiceSchema).min(2).max(12),
    correctPairs: z.array(z.object({ leftId: z.string(), rightId: z.string() })),
  }),
  z.object({
    ...common,
    type: z.literal("ordering"),
    items: z.array(choiceSchema).min(3).max(10),
    correctOrder: z.array(z.string()),
  }),
  z.object({
    ...common,
    type: z.literal("diagram_labelling"),
    image: imageSchema,
    evaluation: shortTextEvaluation,
    labels: z.array(textPartSchema.extend({ marker: z.string().min(1) })).min(1).max(15),
    wordBank: z.array(z.string().min(1)).nullable(),
  }),
  z.object({
    ...common,
    type: z.literal("fill_in_blanks"),
    evaluation: shortTextEvaluation,
    blanks: z.array(textPartSchema).min(1).max(10),
    wordBank: z.array(z.string().min(1)).nullable(),
  }),
  z.object({
    ...common,
    type: z.literal("descriptive"),
    length: z.enum(["short", "long", "essay"]),
    evaluation: z.enum(["ai_auto", "ai_suggest", "manual"]),
    rubric: z
      .array(
        z.object({
          criterion: z.string().min(1),
          description: z.string().min(1),
          maxPoints: z.number().positive(),
        }),
      )
      .min(1),
    modelAnswer: z.string().nullable(),
    suggestedWordRange: z.object({ min: z.number().int(), max: z.number().int() }).nullable(),
  }),
]);

const contextSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().nullable(),
    text: z.string().nullable(),
    image: imageSchema.nullable(),
  })
  .refine((context) => context.text !== null || context.image !== null, {
    message: "A context needs text, an image, or both",
  });

const levelSchema = z
  .object({
    ages: z.object({ min: z.number().int().min(3), max: z.number().int().max(19) }),
    label: z.string().min(1).nullable(),
    curriculum: z.string().min(1).nullable(),
  })
  .refine((level) => level.ages.min <= level.ages.max, { message: "ages.min must not be above ages.max" });

const quizShape = z.object({
  quizId: z.string().regex(/^[a-z0-9-]+$/),
  quizVersion: z.number().int().positive(),
  title: z.string().min(1),
  level: levelSchema.nullable(),
  subject: z.string().min(1),
  description: z.string().min(1),
  contexts: z.array(contextSchema),
  questions: z.array(questionSchema).min(1).max(100),
});

export type Quiz = z.infer<typeof quizShape>;

export const quizSchema = quizShape.superRefine((quiz, ctx) => {
  for (const problem of findProblems(quiz)) {
    ctx.addIssue({ code: "custom", message: problem });
  }
});
export type Question = z.infer<typeof questionSchema>;
export type QuestionType = Question["type"];
export type QuestionOf<T extends QuestionType> = Extract<Question, { type: T }>;
export type QuizContext = Quiz["contexts"][number];
export type QuizLevel = z.infer<typeof levelSchema>;
export type QuizImage = z.infer<typeof imageSchema>;
export type Choice = z.infer<typeof choiceSchema>;

const BLANK = /\[\[([^\]]+)\]\]/g;

export function blankIdsInPrompt(prompt: string): string[] {
  return [...prompt.matchAll(BLANK)].map((match) => match[1] ?? "");
}

function duplicates(values: string[]): string[] {
  return values.filter((value, index) => values.indexOf(value) !== index);
}

function findProblems(quiz: Quiz): string[] {
  const problems: string[] = [];
  const contextIds = quiz.contexts.map((context) => context.id);

  for (const id of duplicates(contextIds)) problems.push(`Context id ${id} is used twice`);
  for (const id of duplicates(quiz.questions.map((q) => q.id))) problems.push(`Question id ${id} is used twice`);

  for (const context of quiz.contexts) {
    if (!quiz.questions.some((q) => q.contextId === context.id)) {
      problems.push(`Context ${context.id} is not used by any question`);
    }
  }

  for (const q of quiz.questions) {
    const at = `Question ${q.id}`;
    if (q.contextId !== null && !contextIds.includes(q.contextId)) {
      problems.push(`${at} refers to missing context ${q.contextId}`);
    }

    switch (q.type) {
      case "single_choice": {
        if (!q.options.some((o) => o.id === q.correctOptionId)) problems.push(`${at}: correctOptionId is not an option`);
        break;
      }
      case "multi_select": {
        const ids = q.options.map((o) => o.id);
        if (q.correctOptionIds.some((id) => !ids.includes(id))) problems.push(`${at}: a correct option is not an option`);
        break;
      }
      case "matching": {
        const left = q.leftItems.map((i) => i.id);
        const right = q.rightItems.map((i) => i.id);
        const paired = q.correctPairs.map((p) => p.leftId);
        if ([...left].sort().join() !== [...paired].sort().join()) problems.push(`${at}: needs exactly one pair per left item`);
        if (q.correctPairs.some((p) => !right.includes(p.rightId))) problems.push(`${at}: a pair uses a missing right item`);
        break;
      }
      case "ordering": {
        const ids = q.items.map((i) => i.id);
        if ([...ids].sort().join() !== [...q.correctOrder].sort().join()) problems.push(`${at}: correctOrder must list every item once`);
        break;
      }
      case "diagram_labelling": {
        for (const marker of duplicates(q.labels.map((l) => l.marker))) problems.push(`${at}: marker ${marker} is used twice`);
        problems.push(...wordBankProblems(at, q.labels, q.wordBank));
        break;
      }
      case "fill_in_blanks": {
        const inPrompt = blankIdsInPrompt(q.prompt);
        const ids = q.blanks.map((b) => b.id);
        if ([...inPrompt].sort().join() !== [...ids].sort().join()) problems.push(`${at}: every blank must appear exactly once in the prompt as [[id]]`);
        problems.push(...wordBankProblems(at, q.blanks, q.wordBank));
        break;
      }
      case "descriptive": {
        const total = q.rubric.reduce((sum, c) => sum + c.maxPoints, 0);
        if (total !== q.points) problems.push(`${at}: points must equal the rubric total (${total})`);
        break;
      }
      case "true_false":
      case "short_answer":
        break;
    }
  }
  return problems;
}

function wordBankProblems(at: string, parts: { id: string; acceptedAnswers: string[] }[], wordBank: string[] | null): string[] {
  if (wordBank === null) return [];
  return parts
    .filter((part) => part.acceptedAnswers.some((answer) => !wordBank.includes(answer)))
    .map((part) => `${at}: every accepted answer of ${part.id} must be in the word bank`);
}
