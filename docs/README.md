# Quizzie design docs

Status: **being built.** Implemented so far: sign-in (development and Supabase), account details, child profiles with a page for each child, settings, quiz review, setting answers by hand, publishing, assigning, unassigning and reassigning quizzes, child preview, children taking quizzes with a sidebar and results, AI marking short and written answers ([Marking by AI](product-rules.md#marking-by-ai)), the parent marking answers left to them, making quizzes from uploaded PDFs and photos through OpenRouter, text-only questions for now ([Making a quiz from files](data-and-accounts.md#making-a-quiz-from-files)), plus a model comparison command ([Calling the model](ai-contract.md#calling-the-model)) and, for the app owner, importing contract A JSON. The code is described in the [repository README](../README.md).

In v1 a **parent** makes and manages quizzes, a **child** takes them, and the **app owner** makes the global quizzes anyone can browse. [Accounts, profiles and quiz ownership](data-and-accounts.md#accounts-profiles-and-quiz-ownership) has the details.

| Document | What it covers |
|---|---|
| [AI contract](ai-contract.md) | The data exchanged with the AI model: contract A (quiz extraction), B (answer grading) and C (answer filling), how they are enforced, how the model is called, and versioning |
| [App contract](app-contract.md) | The data exchanged between the web app and the API: the answer-free view, answer shapes, text limits, submission and the result view |
| [Product rules](product-rules.md) | Evaluation settings and scoring, descriptive answers, images and settings |
| [Data and accounts](data-and-accounts.md) | Roles, accounts, global quizzes and copies, personal details, database tables, quizzes and attempts |
| [Architecture](architecture.md) | Tech stack, AWS hosting, sign-in with Supabase Auth, temporary uploads and upload limits |
| [End-to-end test scenarios](e2e-scenarios.md) | The journeys and corner cases end-to-end tests should cover: quiz edits, assigning and reassigning quizzes, taking a quiz, results, marking answers, and the child's menu and sidebar so far |
| [Roadmap](roadmap.md) | Future enhancements beyond v1 |

## Still open

- setting up Quizzie's own email service for Supabase's confirmation and password reset emails before launch ([Signing in](architecture.md#signing-in))
- how an adult who signs up to take quizzes themselves is supported. Today the account holder makes quizzes and only child profiles take them, though a profile's age can already be up to 60. The options:
  - **A.** The adult adds a profile for themselves and takes quizzes as that profile. The data model doesn't change, and every attempt still belongs to a profile; the UI says "Learners" instead of "Children". Recommended to start with.
  - **B.** As A, plus a "for my children / for myself / both" choice in the first-time details. "For myself" creates their own profile from their details. Worth adding if many adults sign up for themselves.
  - **C.** The account itself takes quizzes. Attempts would belong to either a profile or the account, which affects every attempt, result and permission rule, so not recommended.

  An adult taking their own quiz can see its answers in the parent view, as any account holder can; that's acceptable for self-study. Choosing A or B also means renaming "child" to "learner" in the docs and UI wherever it means whoever takes the quiz ([Accounts, profiles and quiz ownership](data-and-accounts.md#accounts-profiles-and-quiz-ownership))
- how long attempts and their answers are kept: every answer to every question in every attempt is stored, so a retention rule (e.g. archive or delete after two years) is worth deciding before launch, also as a privacy commitment for children's data ([Attempts](data-and-accounts.md#attempts))
- whether a child's answers are saved as they go, so a closed tab or a flat battery doesn't lose the attempt, or only sent at submit. Saving as they go would use the same answer shapes ([Answer shapes](app-contract.md#answer-shapes))
- which AWS service runs the API: App Runner or ECS Fargate ([Hosting](architecture.md#hosting))
- the remaining stack choices: PDF and image processing, testing tools and infrastructure as code ([Tech stack](architecture.md#tech-stack))
- whether a quiz level's `label` and `curriculum` improve AI grading, or only the age range matters. To settle it once AI grading exists, grade 20–30 teacher-marked answers three ways (no level, ages only, ages with label and curriculum) and compare with the teacher's marks. If they make no difference, keep them for display and stop sending them to the AI ([Contract B request](ai-contract.md#contract-b-request))
- whether AI grading uses the **child's** age as well as the quiz's level. Every child profile has a `birthYear`, so contract B could send the child's age, for example when the quiz has no level, or always so an essay by a 7-year-old is judged as one. Decide when grading is built, alongside the item above ([Contract B request](ai-contract.md#contract-b-request), [Accounts, profiles and quiz ownership](data-and-accounts.md#accounts-profiles-and-quiz-ownership))
- whether to offer evaluation templates for descriptive answers: text instructions telling the AI how to judge, with a section each for `short`, `long` and `essay`. The idea:
  - The built-in templates would be a neutral "Quizzie standard" default, plus NAPLAN-style and 6+1-Trait-style options.
  - The template would be chosen per account as a default and overridden per quiz. It would be sent once per grading call in `gradingContext`.
  - Rubrics stay: the rubric decides the points, and the template guides how its criteria are judged.

  Still to decide:
  - whether parents can write their own templates
  - whether the template also shapes the rubric when the AI writes it
  - whether a question can override the quiz's template
  - whether essays get a genre (narrative, persuasive, informative)
  - how templates interact with the rule that spelling isn't marked down
  - whether we may use the NAPLAN and "6+1 Trait" names, since "6+1 Trait" is a trademark of Education Northwest and the NAPLAN marking guides are published by ACARA. Template text would be our own, not copied

  ([Question fields per type](ai-contract.md#question-fields-per-type), [Contract B request](ai-contract.md#contract-b-request))
