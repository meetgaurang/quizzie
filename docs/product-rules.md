# Product rules

How quizzes behave for parents and children: grading, what children see, descriptive answers, images and settings. Status and open items: [README](README.md).

## Evaluation setting and scoring

How answers are marked is set for the whole quiz, never per question. Every question of a kind in a quiz is marked the same way:

| Question type | Quiz setting | Values | Copied from the account's |
|---|---|---|---|
| `single_choice`, `multi_select`, `true_false`, `matching`, `ordering` | None: always `automatic` | `automatic` | — |
| `short_answer`, `diagram_labelling`, `fill_in_blanks` | `shortAnswerEvaluation` | `accepted_answers_only`, `accepted_answers_then_ai`, `accepted_answers_then_parent` | `shortAnswerEvaluationDefault` |
| `descriptive` | `descriptiveEvaluation` | `ai_auto`, `ai_suggest`, `manual` | `descriptiveEvaluationDefault` |

What each value does:

| Value | Flow |
|---|---|
| `automatic` | Compared with the correct option(s), true/false answer, pairs or order. Multi-select, matching and ordering can earn part of the points (below) |
| `accepted_answers_only` | Matched against `acceptedAnswers` (per label or blank, for diagram labelling and fill in the blanks), ignoring case, surrounding spaces and repeated spaces. With a `wordBank`, the child picks a word, so it's an exact match |
| `accepted_answers_then_ai` | Same match first; if there's no match, contract B decides |
| `accepted_answers_then_parent` | Same match first; if something typed doesn't match, the parent marks it ([Marking by the parent](#marking-by-the-parent)) |
| `ai_auto` | AI grade goes straight to the child, unless `needsReview` is true, in which case it waits for the parent |
| `ai_suggest` | AI grade is a suggestion; the parent accepts or changes it before the child sees it |
| `manual` | No AI call; the parent grades with the rubric |

Scoring, as a share of the question's `points`:

| Type | Points awarded |
|---|---|
| `single_choice`, `true_false`, `short_answer` | Full points if correct, otherwise 0 |
| `multi_select` | Full points if exactly the correct options are picked; half points if at least one correct option is picked but not exactly the correct set; 0 if no correct option is picked (including nothing picked) |
| `matching` | A share per correct pair: points × correct pairs ÷ left items |
| `ordering` | A share per item in its correct position: points × items in place ÷ items |
| `diagram_labelling` | A share per correct label: points × correct labels ÷ labels |
| `fill_in_blanks` | A share per correct blank: points × correct blanks ÷ blanks |

For example, a matching question worth 2 points with 3 of 4 pairs right earns 1.5 points. Unanswered pairs, positions, labels and blanks count as wrong. Points awarded are rounded to two decimal places.

Picking every option of a multi-select question scores 0, unless every option is correct. Otherwise picking everything would always earn half points.

- **Whether a question needs AI evaluation** follows from its type and the quiz's setting for it: `accepted_answers_then_ai`, `ai_auto` or `ai_suggest`. There is no separate flag to keep in sync.
- **Whether a quiz needs AI evaluation** is calculated: true if any of its questions does. It is not stored.
- **Where the quiz settings come from:**
  - **Account** — `shortAnswerEvaluationDefault` and `descriptiveEvaluationDefault` in the account's settings. Defaults for a new account: `accepted_answers_only` and `ai_auto`.
  - **Quiz** — `shortAnswerEvaluation` and `descriptiveEvaluation`, always set. They are **copied** from the account when the quiz is created, so changing the account settings later never changes existing quizzes.
  - The parent changes them for the whole quiz, in the quiz's settings. Each applies to every question of its kind in the quiz, including ones added later. They change how answers are graded, so changing one increments `quizVersion` and follows the usual edit rules ([Quizzes](data-and-accounts.md#quizzes)); attempts already submitted keep their grades.
  - A global quiz has its own values, set by the app owner, and they are copied with the quiz.
- **The AI extraction response says nothing about marking.** How to grade is the parent's decision.

## Marking by AI

Answers the quiz leaves to AI are marked in the background after the child submits: a typed short answer, blank or label that matches no accepted answer when `shortAnswerEvaluation` is `accepted_answers_then_ai`, and a typed written answer when `descriptiveEvaluation` is `ai_auto` or `ai_suggest`. Blank answers are marked wrong without waiting, as always.

- **One AI call per attempt**, with only the answers that need AI ([Contract B](ai-contract.md#contract-b-answer-grading)). For blanks and labels, only the typed parts that didn't match are sent. The model is the app owner's **Marking answers** model (`gradingModel`, below).
- **What happens to each mark:**

  | Answer | Then |
  |---|---|
  | Short answer, blank or label | The AI's right or wrong counts straight away |
  | Written answer, `ai_auto` | The AI's points count straight away, unless the AI flags it (`needsReview`: unsure, off-topic, or the answer tries to instruct it). A flagged answer waits for the parent, with the AI's reason and points filled in |
  | Written answer, `ai_suggest` | Waits for the parent, with the AI's points filled in, to confirm or change |

- **When AI can't mark an answer,** it goes to the parent to mark, with a note saying why: no Marking answers model is chosen or the server has no AI ("AI marking isn't set up, so this is yours to mark"), the AI service failed, or the AI's mark broke the rules even after it was asked once more. One bad mark never holds up the others.
- **While AI is marking,** the child's result screen says "Your answers are being marked" and the parent's results page says "Being marked by AI"; both check back every few seconds and show the result when it's ready. If the server stops meanwhile, it carries on marking those attempts when it starts again.
- **The parent sees** "Marked by AI" on each AI-marked answer, with the AI's comments: its reasoning for a short answer or each blank or label, and its feedback for each rubric criterion and overall. **Change mark** works as for the parent's own marks; the new mark becomes the parent's, and the AI's comments stay.
- **The child never sees the AI's comments,** only the result or points, as `resultVisibility` allows.
- Answers that were waiting for AI before AI marking existed were handed to the parent, with the note "This was submitted before AI marking was available."

## Marking by the parent

The parent marks an answer when the quiz leaves it to them: a written answer when `descriptiveEvaluation` is `manual`, and a typed short answer, blank or label that matches no accepted answer when `shortAnswerEvaluation` is `accepted_answers_then_parent`. Blank answers are marked wrong without waiting. The parent also confirms AI suggestions and flagged answers, marks what AI couldn't, and can change any AI mark ([Marking by AI](#marking-by-ai)).

- **Where:** The **View results** link on a finished child's row of the quiz's Children tab opens that child's results. When answers are waiting for the parent, the link says **Mark answers** instead. The page shows one attempt at a time. When there are several, a dropdown lists them latest first, each with when it was finished (in the parent's time zone) and its score, "N to mark" or "Being marked by AI"; the latest is selected. It shows the score or "Waiting to be marked", and every question with the child's answer and the correct answer, whatever the quiz's `resultVisibility`. Answers waiting for the parent are highlighted.
- **How many are waiting:** "N answers to mark" shows in the attempt's summary and per child on the Quizzes list; on the Children tab, the child's link says **Mark answers**. Only answers waiting for the parent count.
- **How each kind is marked:**

  | Question | Mark | Points |
  |---|---|---|
  | `short_answer` | Right or Wrong | All or none |
  | `fill_in_blanks`, `diagram_labelling` | Right or Wrong for each blank or label that didn't match; matched ones are already right | A share per right blank or label, as in automatic marking |
  | `descriptive` | Points for each rubric criterion, from 0 to its `maxPoints` | The sum |

- Each answer saves on its own. Once nothing in the attempt is waiting, it gets its score, and the child sees it as `resultVisibility` allows.
- **Change mark** reopens a mark the parent or AI gave, filled in as it was, and saving recalculates the score. Automatic marks and accepted-answer matches can't be changed.
- Marking right doesn't add the child's text to the accepted answers.
- Marks are given against the attempt's own version of the quiz, and are stored on the answer with what the parent chose (`parentMark`).

## Seeing earlier attempts

When a child has submitted a quiz more than once, both the parent's results page for that child and the child's own result screen have an **Attempt** dropdown, the same on both:

- It sits on the right of the page header, or on its own line under the title on a phone. With one attempt there's no dropdown.
- The attempts are listed latest first, and the latest is selected. Each shows when it was finished ("Today, 4:05 pm (latest)", "Yesterday, 9:12 am", "Tue 16 Dec, 7:40 pm", with the year once it isn't this year), in the account's time zone, then its status.
- **Status for the parent:** "Being marked by AI", "N to mark" or the score.
- **Status for the child:** "Being marked", "Waiting to be marked" or the score.
- The child sees each attempt as `resultVisibility` allows now. With "Nothing, only that it's done" there's no dropdown.
- While a reassigned quiz is in the child's To do list, it isn't in Done, so the child can't open earlier attempts during a retake.

## Answering descriptive questions: type or upload

For descriptive questions, a child either **types** the answer or **uploads** it as one or more photos or PDFs of a handwritten or printed page. Handwritten and printed uploads are handled the same way.

Whether uploading is allowed is the `allowAnswerUpload` setting (true/false):

- **Account** — in the account's settings. Default for a new account: `false` (uploads not allowed).
- **Quiz** — on the quiz, `true`, `false`, or `null` to use the account value. A quiz-level value overrides the account one.
- When uploading is allowed, the child picks type or upload per question. When it isn't, the child types.
- Changing `allowAnswerUpload` is not a change to the quiz's questions, so it does not increment `quizVersion`.
- The effective value is recorded on the attempt when it starts and applies for that whole attempt, so a child who has already uploaded isn't caught out by a change mid-attempt.

File formats (source files, answer key files, replacement images and child answer uploads): JPEG, PNG, GIF, WebP and PDF are sent to the AI as they are. HEIC/HEIF photos (the iPhone default) are converted to JPEG on the server first. Any other format is rejected with a message listing the accepted ones.

Uploaded answers:

- Several files per answer are allowed, for answers longer than one page (limits in [Upload limits](architecture.md#upload-limits)).
- The files are stored with the attempt, and deleted if the attempt is discarded because the quiz changed ([Attempts](data-and-accounts.md#attempts)).
- With AI grading, the grading response includes a `transcription` ([Grading response for a descriptive answer](ai-contract.md#grading-response-for-a-descriptive-answer)). An unreadable upload sets `needsReview` instead of getting a low mark.
- With `manual` grading, the parent grades from the files; no AI call is made.
- `suggestedWordRange` is only a guide for uploads; it can't be checked before submitting.
- In the result view ([What the child sees after submitting](app-contract.md#what-the-child-sees-after-submitting)), "the child's own answer" for an upload is the uploaded files.

## Showing points while taking a quiz

Whether a child sees what each question is worth ("Question 1 · 2 points"), and the quiz's total under its title ("6 questions · 7 points"), while taking a quiz is the `showQuestionPoints` setting (true/false):

- **Account** — in the account's settings. Default for a new account: `true` (points shown).
- **Quiz** — on the quiz, `true`, `false`, or `null` to use the account value. A quiz-level value overrides the account one.
- It only changes what the child sees, not how answers are graded, so it does not increment `quizVersion`.
- The answer-free view carries the effective value as `showQuestionPoints` ([App contract](app-contract.md)). The points themselves are still sent, because they aren't part of the answer key. Results after submitting follow `resultVisibility`, not this setting.

## Duration and time limit

A quiz can have a **duration**: how long it should take, in whole minutes from 1 to 300. It is optional.

- **From the AI:** extraction always returns one ([Contract A response](ai-contract.md#contract-a-response)): the time printed on the sources if there is one, otherwise an estimate. A new quiz starts with that duration and `not_enforced`.
- **The parent** can change or remove it on the quiz's details, under the title. Their value replaces the AI's for good; the AI's value isn't shown again.

The **time limit** (`timeLimit`) decides what the duration does:

| Value | Child | When time runs out |
|---|---|---|
| `none` | No timer, and no time shown anywhere | — |
| `not_enforced` | A countdown, with the duration shown before starting | The child can keep going; the attempt records how far over time it finished |
| `enforced` | A countdown, with warnings at 5 minutes and 1 minute left | The answers so far are submitted automatically |

- A time limit other than `none` needs a duration. Without a duration, the time limit is `none`.
- It is set on each quiz only; there is no account setting.
- The duration and the time limit change how an attempt runs, so changing either increments `quizVersion` and follows the usual edit rules ([Quizzes](data-and-accounts.md#quizzes)).
- **The server keeps the time.** An attempt records when it started; the clock keeps running if the child leaves and comes back, and there is no pausing. With `enforced`, the server refuses answers after the limit, allowing a few seconds for slow connections.
- The parent's quiz page shows the duration (and "enforced") unless the time limit is `none`. The answer-free view carries `timeLimit: {minutes, enforced}`, or `null` when there is none ([App contract](app-contract.md)).
- **For later:** extra time for one child, for example time and a half.

## Images in questions, options and contexts

The model picks the crop, the server cuts it out once, and the parent can replace or remove it.

- **Cropping:** straight after extraction, while the uploaded files still exist ([Uploaded files are temporary](architecture.md#uploaded-files-are-temporary)), the server renders the PDF page (or takes the uploaded photo, after HEIC conversion), cuts out `box`, and saves the result in S3, with a `quiz_images` row and a random file name that reveals nothing about the answer.
- **Stored quiz:** a question, option or context stores the image (`imageId`) and its `description`, not the box.
- **Review:** the parent checks each image. The review screen reminds them to check that an image doesn't include an answer (e.g. a ticked box on a worksheet with an answer key). For each image the parent can:
  - **Replace** it by uploading an image file they cropped themselves (a screenshot, a photo or an edited picture). The same formats as other uploads, with HEIC converted to JPEG; resized by the server and saved with a new random name. The `description` is kept, and the parent can edit it.
  - **Remove** it.
- Parents can't **add** an image where there isn't one in v1 ([Roadmap](roadmap.md)). A `diagram_labelling` question must keep its image, so its image can be replaced but not removed.
- Any change to an image is a change to the question, so it increments `quizVersion` and follows the usual edit rules ([Quizzes](data-and-accounts.md#quizzes)).
- **Children** see question, option and context images in the answer-free view, and in the result view where the question text is shown (`score_results_and_answers`).

## Settings summary

| Setting | Set by | Default | Quiz-level override | Applied |
|---|---|---|---|---|
| `resultVisibility` | Each account | `score_results_and_answers` | Yes | Whenever results are viewed |
| `shortAnswerEvaluationDefault` | Each account | `accepted_answers_only` | No: copied into the quiz's own `shortAnswerEvaluation`, which is part of the quiz | When a quiz is created |
| `descriptiveEvaluationDefault` | Each account | `ai_auto` | No: copied into the quiz's own `descriptiveEvaluation`, which is part of the quiz | When a quiz is created |
| `allowAnswerUpload` | Each account | `false` | Yes | Fixed for an attempt when it starts |
| `showQuestionPoints` | Each account | `true` | Yes | Whenever the quiz is shown to a child |
| `maxQuestionsPerQuiz` | The app owner, app-wide | 75 | **No** | Checked at extraction and whenever a quiz is saved. Can't exceed the hard limit of 100 ([Upload limits](architecture.md#upload-limits)) |
| `extractionModel` | The app owner, app-wide, on the Settings page | none | **No** | The AI model used for every parent's uploads. Until it is set, only the app owner can make quizzes from files, choosing a model on each upload ([Making a quiz from files](data-and-accounts.md#making-a-quiz-from-files)) |
| `gradingModel` | The app owner, app-wide, on the Settings page ("Marking answers") | none | **No** | The AI model that marks answers ([Marking by AI](#marking-by-ai)). Until it is set, answers meant for AI go to the parent |

The five account settings start at the defaults above when an account is created, and the parent can change them. Global quizzes have no account; their quiz-level values are copied with them ([Accounts, profiles and quiz ownership](data-and-accounts.md#accounts-profiles-and-quiz-ownership)), and a `null` value means the copying account's setting.

None of these settings increments `quizVersion`. A quiz's `shortAnswerEvaluation` and `descriptiveEvaluation` are not among them: they are part of the quiz, and changing them does.

Lowering `maxQuestionsPerQuiz` below a quiz's current number of questions doesn't delete anything; the quiz just can't gain more questions until it is back under the limit.
