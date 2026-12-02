# Quizzie example: quiz rendering

A standalone app for trying the quiz-taking experience before the real app exists. It lists the quizzes in `quizzes/`, lets you take any of them, and when you finish it downloads an evaluation file for AI grading.

## Run it

```bash
pnpm install
pnpm dev
```

Then open http://localhost:5173. `pnpm test` runs the marking tests and `pnpm build` type-checks and builds.

## How it maps to the design docs

- **Quizzes** in `quizzes/*.json` are stored quizzes with their answer keys, validated by the Zod schema in `src/quiz/schema.ts` when the app loads.
- **The quiz screen only sees the answer-free view** (`src/quiz/view.ts`), as in the [app contract](../docs/app-contract.md). In the real app the API builds it; here the browser does.
- **Answers** use the [answer shapes](../docs/app-contract.md#answer-shapes) and [text limits](../docs/app-contract.md#text-limits).
- **Marking** (`src/quiz/marking.ts`) follows the [scoring rules](../docs/product-rules.md#evaluation-setting-and-scoring). In the real app this runs on the server.

## Adding a quiz

Add a JSON file to `quizzes/` in the same format as the others. Images go in `public/images/` and are referenced as `/images/name.svg`. If the file breaks a rule, the app shows the schema error in the console.

## The evaluation file

Finishing a quiz downloads `attempt-<quizId>-<time>.json`:

- `quiz` and `attempt`: which quiz and version, and when the attempt started and was submitted.
- `summary`: total points, points marked so far, and how many questions wait for AI or a parent.
- `questions[]`: for every question, the full question with its answer key or rubric, its shared context, the child's `answer` (or `null`), and the browser's `marking`. `marking.status` is `graded`, `needs_ai` or `needs_parent`.
- `aiGradingRequest`: the one request to send to the AI for this attempt, in the shape of contract B ([Contract B request](../docs/ai-contract.md#contract-b-request)), or `null` if nothing needs AI. Its `gradingContext.level` is the quiz's level (`null` if the quiz has none), so answers are judged for that age. Its `items` hold only the `needs_ai` answers: each question with its context and the answer to judge. For labels and blanks, an item holds only the parts that didn't match an accepted answer.

## Not in this example

Photo uploads for written answers, saving answers as the child goes, sign-in, and a server.
