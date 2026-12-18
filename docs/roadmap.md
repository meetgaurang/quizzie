# Roadmap: future enhancements (not in v1)

1. **Generating new questions** — v1 only extracts questions that already exist in the uploaded files. A later version could also write new questions from study material (notes, textbook chapters). The design discussed so far:
   - **Auto mode:** the model decides per source whether to extract, generate or both, so a chapter followed by end-of-chapter questions gets its existing questions extracted and new ones added.
   - **Contract additions:** each question gets an `origin` (`extracted` \| `generated`), and `answerBasis` gains `source_text`: a generated question's answer must be backed by a quoted passage from the source. The request gains generation options: how many questions to generate (never more than what's left under `maxQuestionsPerQuiz`) and their difficulty. `contentKind` would distinguish study material from plain unusable sources.
   - **Review:** generated questions get a "Generated" badge. Whether the question is fair and the answer right stays the parent's judgment in review.
   - **Images:** generated questions could reuse diagrams from the source, but the model can't draw new images.
   These are additions, so they can come as a new contract version without breaking quizzes created in v1.
2. **Regenerating a single question during review** — asking the AI to redo one question. Without it, the parent fixes a question by hand (item 9). It can be added later as an extra request shape in contract A without changing the existing one.
3. **Adding images** — adding a picture to a question or option that has none. In v1 a parent can only replace or remove the images the model picked ([Images in questions, options and contexts](product-rules.md#images-in-questions-options-and-contexts)).
4. **Teachers, schools and classes** — new account types beyond parents and children. Teachers and students would take the parent and child roles ([Accounts, profiles and quiz ownership](data-and-accounts.md#accounts-profiles-and-quiz-ownership)), with classes in place of child profiles.
5. **Several children on one device** — a shared family tablet holds more than one child's sign-in, with a "Who's doing a quiz?" picker that lists only those children ([Children's devices](data-and-accounts.md#childrens-devices)).
6. **Setup PIN** — an optional 4–6 digit PIN per child, set under Devices, that the setup page asks for, so a forwarded or leaked setup link isn't enough to set up a device ([Children's devices](data-and-accounts.md#childrens-devices)):
   - Only a scrambled copy of the PIN is stored. After 5 wrong tries the link locks for 15 minutes, or until the parent resets it, since a 4-digit PIN can otherwise be guessed.
   - Devices already set up don't need it.
   - A lighter alternative to weigh first: tell the parent when a new device is set up, by email or by marking it "New" in the Devices list.
7. **Child username and password** — for older children who use school or shared computers, a login the parent creates, linked to the existing profile. Supabase password sign-in needs an email or phone, so Quizzie would give Supabase an internal address that never receives email.
   - Before any child sign-in ships publicly, check the children's privacy rules that apply, such as COPPA in the US and Australia's Children's Online Privacy Code under the Privacy Act.
8. **Activity log** — a per-account record of what happened, shown to the parent on an Activity page: quizzes generated from uploads first, more kinds of activity later. Each entry records who did it (the parent, a child, the AI, the system, and teachers once they exist) and, later, the organisation. It is separate from the AI call log, which only the app owner sees ([AI calls](data-and-accounts.md#ai-calls)).
9. **Editing questions** — today a parent can change a question's answer and points, but not the question itself, so an AI misreading means making the quiz again. A single **Edit question** form per question would edit everything at once: text, options or items, the correct answer, points and explanation, replacing today's answer editor. Options and the answer are saved together, so removing the correct option can't leave a published quiz without an answer. On a published quiz each save is an ordinary edit: it increments `quizVersion`, and children mid-quiz keep their version ([Quizzes](data-and-accounts.md#quizzes)). In three steps:
    1. Edit the question text, and delete questions.
    2. Edit options, items and blanks together with the answer, type by type, starting with single choice, multi-select and true or false.
    3. Add a question (choose a type, then the same form), and edit passages.

    Adding questions stays within `maxQuestionsPerQuiz`. Diagram labelling questions can't be created until pictures can be added (item 3). Reordering questions comes later.
10. **A page for each child** — today the Children page is a list, and a child's devices, editing and removal open in dialogs over it. Instead, tapping a child would open their own page with:
    - their details (name, birth year, colour), edited on the page
    - their devices: the setup link, renaming and signing out
    - every quiz they've been given or have taken, with where they're up to and their latest result, each linking to that child's results for the quiz ([Marking by the parent](product-rules.md#marking-by-the-parent))
    - removing the child, with the same two-step confirmation

    The Children page itself stays a list of children for opening these pages and adding new ones.
11. **Another look at the child's review screen** — the screen a child reaches after the last question, before Submit. Today it says "You've answered N of M questions", lists "Not finished" and "Flagged to come back to" as Question N buttons, then the Submit button with "Once you submit, you can't change your answers." What to change is still to be decided.
