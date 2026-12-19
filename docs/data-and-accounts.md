# Data and accounts

App data: roles, accounts, quizzes and attempts, and the database tables. This is not part of the [AI contract](ai-contract.md). Status and open items: [README](README.md).

## Tables

| Table | Holds |
|---|---|
| `accounts` | One row per parent account: `authUserId` (the Supabase Auth user id), the parent's details, `isAppOwner`, the account settings |
| `child_profiles` | One row per child profile, including `deviceLinkVersion`, which **Reset link** increases ([Children's devices](#childrens-devices)) |
| `quizzes` | One row per quiz. `contexts` and `questions` are `jsonb` columns, checked by the contract's Zod schemas |
| `quiz_assignments` | Which children each quiz is given to, and `attemptsAllowed`: how many attempts the child may submit (1, plus one for each Reassign) |
| `quiz_versions` | A copy of a quiz version that children have attempted, kept when the quiz is edited ([Quizzes](#quizzes)) |
| `child_devices` | One row per device signed in as a child: the child, the device's name, a scrambled copy of its sign-in code, when it was set up and last used |
| `quiz_uploads` | A record of each uploaded file (the files themselves are temporary, [Uploaded files are temporary](architecture.md#uploaded-files-are-temporary)) |
| `quiz_images` | One row per image; the image file itself is in S3 |
| `extraction_jobs` | One row per upload to make a quiz: its files' names, sizes and pages, the model, its progress, and the quiz it made or why it failed ([Making a quiz from files](#making-a-quiz-from-files)) |
| `ai_calls` | A log of every AI call: who and what it was for, the model and prompt, tokens, cost, time, outcome, and the AI's reply unchanged in a `jsonb` column ([AI calls](#ai-calls)) |
| `attempts` | One row per attempt, numbered per child and quiz by `attemptNumber`; at most one in progress |
| `attempt_answers` | One row per question in an attempt, including skipped ones ([Attempts](#attempts)) |
| `answer_uploads` | One row per file a child uploads for a descriptive answer |
| `app_settings` | App-wide values set by the app owner: `maxQuestionsPerQuiz` and `extractionModel` |

- Document-shaped data (questions, contexts, answers, AI responses) is stored in `jsonb` columns. Everything Quizzie filters or joins on (owner, status, version, grading status) is an ordinary column.
- Image and upload files are not stored in the database; their rows hold their S3 location.
- All access goes through the Quizzie API ([Signing in](architecture.md#signing-in)).

## Accounts, profiles and quiz ownership

Who's who in v1:

| Role | Who | What they can do |
|---|---|---|
| **App owner** | Whoever runs Quizzie | Makes global quizzes the same way a parent makes their own quizzes: upload, review, fill answers, publish. Sets the app-wide limits |
| **Parent** | The account holder, and the account's only login | Creates quizzes from their own uploads, copies global quizzes into the account, edits, fills answers, grades, chooses which children get each quiz, and sees every result. Doesn't take quizzes |
| **Child** | A profile inside the parent's account, with no email or password. Uses Quizzie on a device the parent sets up ([Children's devices](#childrens-devices)) | Takes the quizzes given to them, and sees their own results as allowed by `resultVisibility` ([What the child sees after submitting](app-contract.md#what-the-child-sees-after-submitting)) |
| **Visitor** | Anyone, signed in or not | Browses global quizzes |

Wherever this document says the parent does something to a quiz, the app owner does the same to a global quiz. Teachers, schools and classes come later ([Roadmap](roadmap.md)) and will take the parent and child roles.

**Account:** `accountId`, `authUserId` (the parent's Supabase Auth user), the parent's details, `profiles[]` and the account settings ([Settings summary](product-rules.md#settings-summary)).

Quizzie collects only the personal details it uses:

| Record | Field | Required | Used for |
|---|---|---|---|
| Parent | `firstName` | Yes | Greetings in the app and in emails |
| Parent | `lastName` | No | |
| Parent | `city` | No | |
| Parent | `country` | Yes | Which privacy rules apply; later prices, tax and curriculum |
| Parent | `timeZone` | Yes, detected by the browser | Showing attempt dates and times |
| Child profile | `profileId`, `name` | Yes | A first name or nickname, so the parent can tell profiles apart |
| Child profile | `birthYear` | Yes | Suggesting global quizzes that suit the child's age, and possibly age-appropriate AI grading (an open question). A year, not a date: the age is known to within a year, which is enough to compare with a quiz's age range. Year levels aren't used because they differ between countries |

- The parent's email and password are held by Supabase only. The details above are Quizzie data.
- A new account asks for the required details before anything else, and the parent can change them at any time.
- `country` is an ISO 3166-1 two-letter code, such as `AU`. `timeZone` is an IANA time zone, such as `Australia/Sydney`. The API rejects values it doesn't know.
- `birthYear` must make the child between 1 and 60 years old. The range is deliberately wide, so Quizzie doesn't assume who the learner is.
- Names can be up to 50 characters and the city up to 100.
- An account can have up to 10 child profiles (`MAX_CHILD_PROFILES` in the contract), which can be raised later.
- **Each child has a colour** (`avatarColor`), shown as a round avatar with their initial on the Children page, in "Who gets this quiz" and in the child's own sidebar. It's chosen when the child is added, as the first of the 10 colours (`AVATAR_COLORS` in the contract) that no brother or sister has, so children in a family never share one while there are 10 or fewer. It never changes after that; a removed child's colour is free for the next child added.
- **Each child has their own page**, opened from the list on the Children page (`/children/:profileId`), with three tabs:
  - **Quizzes** (the first tab): every quiz the child has been given or has taken, in the same wording as the quiz's Children tab ("To do", "Taking it now", "Finished 2 days ago · 4.5 out of 8 · 2 attempts", "Reassigned"). Quizzes the child is taking or has to do come first, then finished ones, newest first. The title links to the quiz, and **View results** or **Mark answers** to the child's results for it. Assigning and reassigning stay on the quiz's Children tab. The list comes from `GET /profiles/:profileId/quizzes`.
  - **Devices**: the setup link and signed-in devices ([Children's devices](#childrens-devices)).
  - **Details**: name and birth year, with Save, and **Delete Leo**.
  - **Add child** stays a dialog on the Children page; once added, the new child's page opens on the Devices tab, since setting up a device is the usual next step. The tab is kept in the address (`?tab=devices`).
- **Deleting a child profile deletes it**, with everything that belongs to it: the child's devices are signed out, their quizzes leave their To do and Done lists, and all their attempts, answers, scores and the parent's marks are deleted. The quizzes themselves and other children's results stay.
  - **A child with nothing to lose** (no devices, quizzes or attempts) is deleted after one confirmation: "Leo's profile will be deleted. This can't be undone."
  - **Otherwise it takes two steps.** First, "Delete Leo?" lists what will be deleted, with counts, and only the lines that apply: the profile, devices, quizzes, finished attempts (and how many answers the parent hasn't marked yet), and any quiz the child is in the middle of. Continue leads to "This can't be undone", where Delete Leo stays greyed out until the parent ticks "I understand that Leo's profile, 2 devices and all 7 attempts and their results will be permanently deleted, and can't be recovered."
  - The counts come from `GET /profiles/:profileId/removal`, which changes nothing. If they can't be read, the child can't be deleted until they can.
- Not collected: street address, phone number, and a child's last name, full date of birth, school or photo. If paid plans arrive, the payment provider collects the billing address.

A child profile can later be linked to its own login ([Roadmap](roadmap.md)); the data model doesn't change, because the login points to the existing `profileId`.

### Children's devices

A child takes quizzes on a device the parent sets up for them, such as their own tablet. The child never uses the parent's sign-in, so they can't reach the parent view, answers or other children's results.

- **Each child has one setup link**, shown with a QR code on the **Devices** tab of the child's page. The parent scans the QR code with the child's device, or copies or shares the link to it. The same link sets up any number of devices, and sets a device up again after it was signed out.
- **The link works until the parent uses Reset link.** A new link replaces it and the old one stops working; devices already set up stay signed in. **Anyone with the link can sign in as that child**, so the Devices tab says to share it only with the child's devices, and a device the parent doesn't recognise can be signed out from the list.
- **Links aren't stored.** A link is the child's id and a signature: an HMAC-SHA256 of the child's id and `deviceLinkVersion`, made with the API's `DEVICE_LINK_SECRET`. The API works the link out again to show it, and checks a link by recomputing the signature. Reset increases `deviceLinkVersion`, which changes the signature. Someone with a copy of the database alone can't make a working link.
- **Opening the link** shows "Set up this device for Leo". Confirming signs the browser in as that child with a separate long random code kept in the browser's storage; the database keeps only a scrambled copy (SHA-256) of it. If the browser was signed in as the parent, the parent is signed out there. If it was set up for another child, it switches, and the other child's device entry is removed. If it's already set up for that child, the page just offers to go to the child's quizzes.
- **One child per device.** A child can have several devices.
- **Device names.** The setup page names the device from what the browser reports, such as "Chrome on Pixel 9 Pro", "Safari on iPad" or "Edge on Windows". Chrome and Edge give the phone or tablet model; Safari and Firefox don't, so those show "iPhone", "iPad" or "Android". Anything unrecognised is "Unknown device". The parent can rename a device from the Devices list, up to 60 characters (`MAX_DEVICE_NAME_LENGTH` in the contract).
- **A device stays signed in** until it's signed out, in one of three ways: the parent signs it out from the child's Devices list, which shows when each was set up and last used; someone uses **Sign out** in the child's menu on the device itself, after confirming; or the parent removes the child. Each removes the device's row, so its code can't be used again, and the browser forgets the code (it's kept in local storage).
- **What a child sees:** a sidebar like the parent's, with **To do** and **Done** and how many quizzes are in each, and the child's menu at the bottom with appearance, text size and **Sign out**. Appearance and text size are kept in the browser, so they belong to the device, and a parent sharing the browser shares them. On phones the sidebar is a drawer. On wider screens it collapses when the child starts or carries on with a quiz, can still be opened during it, and comes back after the child submits or leaves the quiz.
- **What a child's device can reach:** only the child area of the web app and the API's `/child/…` endpoints, which act for that child only: the published quizzes given to them, their attempts and their results. A parent's sign-in isn't accepted there, and a child's isn't accepted anywhere else.

**Quiz ownership.** Every quiz has an `owner`: `{kind: "app"}` for a global quiz, or `{kind: "account", accountId}`.

| | Global quiz | Account quiz |
|---|---|---|
| Made by | The app owner only, so the app owner controls what copyrighted material is published | The parent, from their own uploads, or copied from a global quiz |
| Who can see it | Anyone, as the answer-free view ([Answer key stays on the server](app-contract.md#answer-key-stays-on-the-server)): the questions, never the answers | Only that account |
| Attempts | None; it can't be submitted | By the children it is given to |

- A parent's uploads and quizzes are private to their account and never become global.
- The API checks every request for an account quiz, its attempts or its results against the signed-in account.

**Browsing global quizzes.** Only published global quizzes are listed. Anyone can browse them without signing in, in the answer-free view, with no way to submit. Each has an **Assign to my account** button; a visitor who isn't signed in is asked to sign in or create an account first.

**Assign to my account** makes a copy:

- The copy is a new quiz with a new `quizId`, owned by the account, at `quizVersion` 1 and `published`, because a global quiz can only be published once every question has an answer.
- **Copied:** the title, the `level`, the `durationMinutes` and `timeLimit`, the `shortAnswerEvaluation` and `descriptiveEvaluation`, the contexts, the questions with all their answer fields, `answerBasis` and `points`, the images (as new files with new random names), and the quiz-level settings.
- **Not copied:** the AI calls (`ai_calls`), and the `sourceRefs` of questions, contexts and answers. They refer to the app owner's uploads, which the parent never had, so they stay with the global quiz. There are no source files to copy, because uploaded files are deleted after extraction ([Uploaded files are temporary](architecture.md#uploaded-files-are-temporary)).
- The copy records `copiedFrom: {quizId, quizVersion}`.
- The copy is fully editable, like any account quiz. Editing it never changes the global quiz, and later edits to the global quiz never reach copies. Unpublishing or deleting a global quiz doesn't affect existing copies either.
- Assigning the same global quiz again makes another, separate copy. The browse page shows when a quiz is already in the account.

**Assigning a quiz to children.** An account quiz has `assignedProfileIds[]`, the children it's given to; it starts empty, including for a copy.

- A quiz must be published before it can be given to children, so a child always sees every quiz given to them. On a draft, the quiz's Children tab asks the parent to publish it first, and publishing opens that tab.
- **"Who gets this quiz"** on the quiz's Children tab lists every child with where they're up to and one button, which acts straight away. A child who has finished at least once also has a **View results** link beside the button, or **Mark answers** when answers are waiting for the parent, which opens that child's results ([Marking by the parent](product-rules.md#marking-by-the-parent)):

  | The child | Shown as | Button |
  |---|---|---|
  | Not assigned | Not assigned | **Assign** |
  | Assigned, not started | To do | **Unassign** |
  | Taking it | Taking it now, and when they started | none |
  | Finished | When they finished, the latest score, and the number of attempts if more than one | **Reassign** |
  | Reassigned, not started | Reassigned, and the last score | **Unassign** |

- A child takes each quiz once. After submitting, the quiz moves to their **Done** list, with its score or "Waiting to be marked", until the parent reassigns it.
- The Children tab shows how many children the quiz is assigned to out of all of them, such as 2/3.
- A child can't be unassigned from a quiz they're taking, and a finished child isn't offered Unassign, because the quiz stays in their Done list either way.
- Unassigning a child removes the quiz from their To do list. Assigning it again before they start is the same quiz, not a new attempt.
- **Reassign** gives a child a quiz they've finished again, for when an attempt went wrong, such as a flat battery or the wrong child on the tablet.
  - The quiz goes back to the child's To do list as a fresh start (no answers), on the quiz's current version. It leaves their Done list until they submit again, so earlier answers can't be copied. Once they submit, the result screen has an Attempt dropdown for their earlier attempts too ([Seeing earlier attempts](product-rules.md#seeing-earlier-attempts)).
  - Earlier attempts are kept.
  - Until the child starts, **Unassign** puts back the earlier result as it was. Once the child starts, it can't be undone.
  - A finished child who was unassigned earlier still shows as finished, and Reassign gives them the quiz again.
- Changing who a quiz is given to doesn't change its questions, so it doesn't increment `quizVersion`.

## Quizzes

There is one live copy of each quiz. It carries a `quizVersion` number, and every saved change to the quiz increments it.

- Before a change that increments `quizVersion` is saved, the server checks for attempts on the current version, in progress or submitted. If there are any, it first keeps a copy of that version in `quiz_versions`. Versions no one attempted are not kept.
- How many children attempted a version isn't stored; it's counted from `attempts`.
- When a child has started a quiz and not submitted it, the quiz page says so ("Leo started this quiz 10 minutes ago and hasn't submitted it yet"). The parent can still edit it; saving asks first, and the child finishes the version they started.

Changes to a quiz can't be saved while any of its attempts has a pending grade: an AI grading call still running, an `ai_suggest` grade waiting for the parent, a `manual` descriptive answer not yet graded, or an AI grade with `needsReview`. The editor tells the parent how many grades are pending and links to them.

A quiz (a row in `quizzes`):

| Field | Notes |
|---|---|
| `quizId`, `title`, `createdAt`, `updatedAt` | |
| `level` | Optional: who the quiz is for, as a `QuizLevel` ([Contract B request](ai-contract.md#contract-b-request)). Suggested by the AI during extraction when the sources show it; the parent (or the app owner, for a global quiz) can set or change it at any time. AI grading and AI-written answers use it; without it they use a general standard. Changing it changes how answers are graded, so it is an edit: it increments `quizVersion` and follows the usual edit rules |
| `owner` | `{kind: "app"}` (global) or `{kind: "account", accountId}` ([Accounts, profiles and quiz ownership](#accounts-profiles-and-quiz-ownership)) |
| `copiedFrom` | `{quizId, quizVersion}` of the global quiz it was copied from, or `null` |
| `assignedProfileIds` | The children the quiz is given to. Account quizzes only |
| `durationMinutes` | How long the quiz should take, 1–300 minutes, or `null`. Starts from the extraction's `duration` ([Duration and time limit](product-rules.md#duration-and-time-limit)) |
| `timeLimit` | `none` \| `not_enforced` \| `enforced`. Anything but `none` needs a `durationMinutes` |
| `shortAnswerEvaluation` | How every short answer, diagram label and blank in the quiz is graded: `accepted_answers_only` \| `accepted_answers_then_ai` \| `accepted_answers_then_parent`. Copied from the account's `shortAnswerEvaluationDefault` when the quiz is created ([Evaluation setting and scoring](product-rules.md#evaluation-setting-and-scoring)) |
| `descriptiveEvaluation` | How every descriptive answer in the quiz is graded: `ai_auto` \| `ai_suggest` \| `manual`. Copied from the account's `descriptiveEvaluationDefault` when the quiz is created |
| `quizVersion` | Starts at 1; +1 on every saved change |
| `status` | `draft` → `published`. Publishing is blocked while any question has `answerBasis: "none"` |
| `contexts[]` | The shared contexts as they are now ([Question fields every type has](ai-contract.md#question-fields-every-type-has)), each with its image |
| `questions[]` | The questions as they are now, each with `fromAiQuestionId`, `contextId`, `answerBasis` (`answer_key` \| `ai_solved` \| `manual_entry` \| `none`, [Applying the answers](ai-contract.md#applying-the-answers)), `editedAfterDraft: boolean`, `points` |

Which changes count as a new `quizVersion`:

| Change | New version |
|---|---|
| Title, level, `durationMinutes`, `timeLimit`, `shortAnswerEvaluation`, `descriptiveEvaluation`, questions, answers, a question's `points`, images | Yes |
| Publishing, the quiz-level settings ([Settings summary](product-rules.md#settings-summary)), which children it's given to | No |

### Making a quiz from files

The parent chooses PDFs or photos on the **Make a quiz** page. Several files make one quiz, in the order chosen.

1. The API checks the files at once ([Upload limits](architecture.md#upload-limits)): the type is read from the file's contents, not its name, PDF pages are counted, and password-protected or broken PDFs are refused with a clear message. No AI call is made for files that fail.
2. It saves an `extraction_jobs` row (`queued`) and answers straight away. The extraction runs in the background ([Calling the model](ai-contract.md#calling-the-model)), and the page checks back every few seconds, showing how long it has been running. The parent can leave the page; the quiz appears in their list when it is ready.
3. On success the draft is saved, every AI call of the run is linked to it in `ai_calls`, and the page opens the quiz.
4. On failure the job holds the reason and the problems found, and the page shows them with **Try again**, which sends the same files again (the app owner can pick another model first). After a page reload the files must be chosen again.

**Answers (not built yet).** The page will ask the parent to include the answer key if they have one, and whether the AI should work out any answers the files don't give. The choice is kept on the `extraction_jobs` row, and with AI chosen the job runs answer filling straight after extraction ([Contract C: answer filling](ai-contract.md#contract-c-answer-filling)).

**Model.** Parents' uploads use the app-wide `extractionModel` ([Settings summary](product-rules.md#settings-summary)). The app owner can choose any model on each upload, to compare models. The app owner sees which model and prompt made each quiz on its page.

**Pictures are left out for now.** Questions whose own image, options or context have a picture are removed before the draft is saved, because images are cropped from uploads in a later step ([Images in questions, options and contexts](product-rules.md#images-in-questions-options-and-contexts)). The quiz's Check before publishing box says which were left out, and the unchanged AI reply in `ai_calls` still has them. If every question has a picture, the job fails and says why.

**If the server restarts** while jobs are queued or running, they are marked failed when it starts again, asking the parent to try again.

**The app owner can also import quizzes,** for testing without AI costs and for opening replies saved by the model comparison command. Parents don't see Import; the API refuses it from anyone but the app owner. The app owner uploads or pastes a contract A response ([Contract A response](ai-contract.md#contract-a-response)) and the API checks it with the same rules extraction uses, then saves a draft. The response is stored in `ai_calls` with the origin `import` and no provider or model. Imports with images are refused for now; that includes every `diagram_labelling` question.

Points per question are set by the app, not the AI, when the question is created:

| Question type | Default `points` |
|---|---|
| `single_choice`, `multi_select`, `true_false`, `short_answer`, `matching`, `ordering`, `diagram_labelling`, `fill_in_blanks` | 1 |
| `descriptive` | The rubric total (sum of the criteria's `maxPoints`). `null` until the question has a rubric |

The parent can change points in review or when editing. For a descriptive question, `points` always equals its rubric total: to make it worth more, the parent changes the criteria's `maxPoints`, so grades never need scaling.

### AI calls

`ai_calls` holds one row per call to an AI service, written once. The replies are the AI's output, not copies of the quiz: they let us see what the AI produced versus what the parent changed, measure extraction quality, and compare models and prompts. Only the app owner will see this log, across all accounts.

| Field | Notes |
|---|---|
| `runId`, `attempt` | One extraction, or the marking of one attempt, is one run. A retry after a busy service or a rule failure is another attempt in the same run |
| `origin` | `upload` (a parent's upload), `import` (an imported response), `comparison` (`pnpm ai:compare` and `pnpm ai:compare-marking`) or `submission` (marking a child's submitted answers) |
| `kind` | `extraction`, `answer_filling` or `grading` |
| `accountId`, `quizId` | Whose call it was and the quiz it made or marked. Both empty for comparisons. Deleting the account deletes its calls; deleting the quiz keeps them |
| `provider`, `model`, `promptVersion` | e.g. `openrouter`, `google/gemini-3-pro`, `quiz-extraction@3f2a9c1b04de`. Empty for imports |
| `status` | `succeeded` (passed the contract check), `invalid` (a reply that broke the rules, listed in `problems`) or `failed` (no usable reply, explained in `error`) |
| `response` | The reply as JSON, when it was JSON |
| `replyText` | The raw reply, only when it wasn't JSON |
| `inputTokens`, `cachedInputTokens`, `outputTokens`, `costUsd`, `durationMs` | As the service reported them |

A per-account activity log, shown to parents, is planned separately ([Roadmap](roadmap.md), Activity log).

## Attempts

| Field | Notes |
|---|---|
| `attemptId`, `quizId` | |
| `profileId` | The child who made the attempt. Only a child the quiz is given to can start one ([Accounts, profiles and quiz ownership](#accounts-profiles-and-quiz-ownership)) |
| `quizVersion` | The quiz's version when the attempt started. The child answers and is marked against that version, even if the quiz is edited meanwhile |
| `startedAt`, `submittedAt` | |
| `answers[]` | Per question, including skipped ones: `questionId`, the child's `answer` (see [Answer shapes](app-contract.md#answer-shapes)), how it was graded (`automatic`, `accepted_answer`, `ai` or `parent`), `gradingStatus` (`graded` \| `pending`), `result`, `pointsAwarded`, `maxPoints` at the time of grading, the AI's result when AI marked or tried to mark it (`aiGrade`: the checked contract B result, or why AI couldn't mark it; [Marking by AI](product-rules.md#marking-by-ai)), the parent's mark when the parent marked it (`parentMark`: right or wrong, the blanks or labels marked right, or points per rubric criterion; [Marking by the parent](product-rules.md#marking-by-the-parent)), and any AI grading response (contract B) |
| `score`, `maxScore` | Calculated by the server from the answers |
| `awaitingMarking`, `aiMarking` | Whether any answer is still waiting to be marked, and whether AI is marking any of them now |

The shape of each answer, the submission format and the text limits are in the app contract ([Answer shapes](app-contract.md#answer-shapes)).

- **Start** tells the server, which creates the attempt with the quiz's current `quizVersion`. Opening a quiz already started carries on the same attempt, with that version. After a Reassign, Start creates the next attempt, numbered one higher.
- Answers stay on the child's device (browser storage) until **Submit**; they aren't sent as the child goes. Carrying on works on the same device; on another device the questions come back blank. If the device loses them, the child answers again.
- The time limit runs on the device, from when the child pressed Start. An enforced limit sends the answers when time runs out, including when the child comes back to the quiz late.
- Submitting sends every answer once and the server marks them. Submitting again returns the same result.
- An attempt is marked against its own version: the live quiz if it's still current, otherwise the kept copy in `quiz_versions`. Nothing is discarded, and past results keep their full detail.
- Submitted attempts are **not** re-graded when the quiz changes. Points are stored on the attempt, so its score stays the same whatever happens to the quiz later.
