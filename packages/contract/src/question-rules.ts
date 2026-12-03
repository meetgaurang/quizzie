type Choice = { id: string; text: string | null; image: unknown };
type TextPart = { id: string; acceptedAnswers: string[] | null };

export type RuleQuestion = { id: string; prompt: string; contextId: string | null; image: unknown } & (
  | { type: "single_choice"; options: Choice[]; correctOptionId: string | null }
  | { type: "multi_select"; options: Choice[]; correctOptionIds: string[] | null }
  | { type: "true_false"; correctAnswer: boolean | null }
  | { type: "short_answer"; acceptedAnswers: string[] | null }
  | {
      type: "matching";
      leftItems: Choice[];
      rightItems: Choice[];
      correctPairs: { leftId: string; rightId: string }[] | null;
    }
  | { type: "ordering"; items: Choice[]; correctOrder: string[] | null }
  | { type: "diagram_labelling"; labels: (TextPart & { marker: string })[]; wordBank: string[] | null }
  | { type: "fill_in_blanks"; blanks: TextPart[]; wordBank: string[] | null }
  | { type: "descriptive"; rubric: unknown[] | null; modelAnswer: string | null }
);

export type RuleContext = { id: string; text: string | null; image: unknown };

const BLANK = /\[\[([^\]]*)\]\]/g;

export function blankIdsInPrompt(prompt: string): string[] {
  return [...prompt.matchAll(BLANK)].map((match) => match[1] ?? "");
}

function duplicates(values: string[]): string[] {
  return [...new Set(values.filter((value, index) => values.indexOf(value) !== index))];
}

function sameSet(a: string[], b: string[]): boolean {
  return a.length === b.length && [...a].sort().join("\u0000") === [...b].sort().join("\u0000");
}

function choiceProblems(at: string, kind: string, choices: Choice[]): string[] {
  const problems = duplicates(choices.map((choice) => choice.id)).map((id) => `${at}: ${kind} id ${id} is used twice`);
  for (const choice of choices) {
    if (choice.text === null && choice.image === null)
      problems.push(`${at}: ${kind} ${choice.id} needs text or an image`);
  }
  return problems;
}

function wordBankProblems(at: string, parts: TextPart[], wordBank: string[] | null): string[] {
  if (wordBank === null) return [];
  return parts
    .filter((part) => part.acceptedAnswers?.some((answer) => !wordBank.includes(answer)))
    .map((part) => `${at}: every accepted answer of ${part.id} must be in the word bank`);
}

export function questionProblems(q: RuleQuestion): string[] {
  const at = `Question ${q.id}`;
  switch (q.type) {
    case "single_choice": {
      const problems = choiceProblems(at, "option", q.options);
      if (q.correctOptionId !== null && !q.options.some((option) => option.id === q.correctOptionId)) {
        problems.push(`${at}: correctOptionId ${q.correctOptionId} is not an option`);
      }
      return problems;
    }
    case "multi_select": {
      const problems = choiceProblems(at, "option", q.options);
      const ids = q.options.map((option) => option.id);
      if (q.correctOptionIds !== null) {
        for (const id of q.correctOptionIds.filter((id) => !ids.includes(id))) {
          problems.push(`${at}: correct option ${id} is not an option`);
        }
        for (const id of duplicates(q.correctOptionIds)) problems.push(`${at}: correct option ${id} is listed twice`);
      }
      return problems;
    }
    case "matching": {
      const problems = choiceProblems(at, "item", [...q.leftItems, ...q.rightItems]);
      if (q.correctPairs !== null) {
        const left = q.leftItems.map((item) => item.id);
        const right = q.rightItems.map((item) => item.id);
        const paired = q.correctPairs.map((pair) => pair.leftId);
        if (!sameSet(left, paired)) problems.push(`${at}: needs exactly one pair for each left item`);
        if (q.correctPairs.some((pair) => !right.includes(pair.rightId))) {
          problems.push(`${at}: a pair uses a right item that doesn't exist`);
        }
      }
      return problems;
    }
    case "ordering": {
      const problems = choiceProblems(at, "item", q.items);
      if (
        q.correctOrder !== null &&
        !sameSet(
          q.items.map((item) => item.id),
          q.correctOrder,
        )
      ) {
        problems.push(`${at}: correctOrder must list every item exactly once`);
      }
      return problems;
    }
    case "diagram_labelling":
      return [
        ...duplicates(q.labels.map((label) => label.id)).map((id) => `${at}: label id ${id} is used twice`),
        ...duplicates(q.labels.map((label) => label.marker)).map((marker) => `${at}: marker ${marker} is used twice`),
        ...wordBankProblems(at, q.labels, q.wordBank),
      ];
    case "fill_in_blanks": {
      const problems = duplicates(q.blanks.map((blank) => blank.id)).map((id) => `${at}: blank id ${id} is used twice`);
      if (
        !sameSet(
          blankIdsInPrompt(q.prompt),
          q.blanks.map((blank) => blank.id),
        )
      ) {
        problems.push(`${at}: every blank must appear exactly once in the prompt as [[id]], with no other [[…]]`);
      }
      return [...problems, ...wordBankProblems(at, q.blanks, q.wordBank)];
    }
    case "true_false":
    case "short_answer":
    case "descriptive":
      return [];
  }
}

export function isAnswered(q: RuleQuestion): boolean {
  switch (q.type) {
    case "single_choice":
      return q.correctOptionId !== null;
    case "multi_select":
      return q.correctOptionIds !== null;
    case "true_false":
      return q.correctAnswer !== null;
    case "short_answer":
      return q.acceptedAnswers !== null;
    case "matching":
      return q.correctPairs !== null;
    case "ordering":
      return q.correctOrder !== null;
    case "diagram_labelling":
      return q.labels.every((label) => label.acceptedAnswers !== null);
    case "fill_in_blanks":
      return q.blanks.every((blank) => blank.acceptedAnswers !== null);
    case "descriptive":
      return q.rubric !== null;
  }
}

export function hasNoAnswer(q: RuleQuestion): boolean {
  switch (q.type) {
    case "diagram_labelling":
      return q.labels.every((label) => label.acceptedAnswers === null);
    case "fill_in_blanks":
      return q.blanks.every((blank) => blank.acceptedAnswers === null);
    case "descriptive":
      return q.rubric === null && q.modelAnswer === null;
    default:
      return !isAnswered(q);
  }
}

export function answerBasisProblems(q: RuleQuestion & { answerBasis: string }): string[] {
  const at = `Question ${q.id}`;
  if (q.answerBasis === "none") {
    return hasNoAnswer(q) ? [] : [`${at}: answerBasis is none, so every answer field must be null`];
  }
  return isAnswered(q) ? [] : [`${at}: answerBasis is ${q.answerBasis}, so every answer field must be filled`];
}

export function contentProblems(contexts: RuleContext[], questions: RuleQuestion[]): string[] {
  const problems: string[] = [];
  const contextIds = contexts.map((context) => context.id);
  for (const id of duplicates(contextIds)) problems.push(`Context id ${id} is used twice`);
  for (const id of duplicates(questions.map((q) => q.id))) problems.push(`Question id ${id} is used twice`);
  for (const context of contexts) {
    if (context.text === null && context.image === null) problems.push(`Context ${context.id} needs text or an image`);
    if (!questions.some((q) => q.contextId === context.id)) {
      problems.push(`Context ${context.id} is not used by any question`);
    }
  }
  for (const q of questions) {
    if (q.contextId !== null && !contextIds.includes(q.contextId)) {
      problems.push(`Question ${q.id} refers to missing context ${q.contextId}`);
    }
    problems.push(...questionProblems(q));
  }
  return problems;
}

export function numberingGaps(questions: { sourceNumber: string | null }[]): number[] {
  const numbers = [
    ...new Set(
      questions
        .map((q) => /^\s*(\d+)/.exec(q.sourceNumber ?? "")?.[1])
        .filter((value): value is string => value !== undefined)
        .map(Number),
    ),
  ].sort((a, b) => a - b);
  const gaps: number[] = [];
  for (let index = 1; index < numbers.length; index++) {
    const previous = numbers[index - 1] ?? 0;
    const current = numbers[index] ?? 0;
    for (let missing = previous + 1; missing < current; missing++) gaps.push(missing);
  }
  return gaps;
}
