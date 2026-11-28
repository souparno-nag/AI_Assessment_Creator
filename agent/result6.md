# Task 6 Result (exam-style paper with answer key)

The paper page (`/assignments/[id]`) now reads as a real exam paper. It has an editable school line, the title, a row of Subject, Class, Time allowed, Maximum marks and Questions, the student lines, sections with green / amber / red difficulty badges, and an answer key that stays hidden until the teacher opens it. Everything in `result5.md` and `result4.md` still holds unless it is changed below.

## Backend

- `buildGenerationPrompt` asks for `prompt, type, marks, difficulty, and answer` on each question. The answer is:
  - for multiple choice, the correct option's letter and text, e.g. "(b) Copper"
  - for numericals, the final value with its working
  - otherwise, a short model answer or the key points
- The output is still strict JSON, with no schema enforcement (that is a later task).
- `GeneratedPaper` questions have an optional `answer: string`.
- `createFallbackPaper` (no API key) puts "Sample answer: the key points of <subject> topic N." on every question.

## Frontend

- **Normaliser (`lib/paper.ts`):**
  - `PaperQuestion.answer` is read from the first usable of `answer`, `answers` (a list is joined with "; "), `solution`, `correctAnswer`, `correct_answer` or `correctOption`, trimmed. Anything else gives `null`.
  - One exception keeps older papers unchanged: an `answers` list that is the question's only list of choices is still read as the options, not as the answer. Before this task, `answers` was already an alias for options.
  - `Paper.hasAnswers` is true when any question has an answer.
- **New helpers (`lib/paper.ts`):**
  - `defaultDurationMinutes(totalMarks)`: 1.2 minutes a mark, rounded up to the next 15, minimum 15, and `null` when the marks are unknown.
  - `paperDurationMinutes(totalMarks, chosen)`: the teacher's time, else the default.
  - `formatDuration`: "1 hour 30 minutes", singular and plural correct.
  - `DURATION_CHOICES`: 15 to 300 minutes in steps of 15.
  - `classHeading`: "Class 9" and "Grade 8" stand alone; "8th" gets a "Class:" label.
  - `schoolNameOrDefault`.
  - `answerKeyFileName`. `pdfFileName` now shares a slug helper with it.
- **Store:**
  - A persisted `settings` slice holds `{ schoolName }`, set with `setSchoolName`. It is stored once per browser under `prashna-papers` (the persisted keys are now assignments, notifications and settings).
  - `setPaperDuration(id, minutes | null)` keeps `durationMinutes` on that paper's `AssignmentSummary`.
- **School line:**
  - A violet `.blank` in Playfair Display, centred above the title, with the placeholder "Your school's name" and the label "School name".
  - It is a one-row `textarea`, so long names wrap on phones. Enter ends the edit.
  - It defaults to `NEXT_PUBLIC_SCHOOL_NAME`, which is in `frontend/.env.example` as "Delhi Public School, Bokaro Steel City".
  - A cleared blank stays empty while the teacher types, then shows the default again on blur.
  - With no name and no default, the page shows the empty blank and the PDFs leave the line out.
  - The stored name is read only once `useStoreHydrated()` is true.
- **Header row:**
  - Order: Subject, Class (`classPhrase` wording), Time allowed, Maximum marks (only when known), Questions. The title and the row are centred now, and the row wraps cleanly at 360 px.
  - Time allowed is a violet `select` blank with options in plain words.
  - With unknown marks and no time set, the time reads "not set". The PDF leaves the time out.
  - A paper this browser has no brief for shows the default time as plain text.
- **Difficulty badges:**
  - Hard was `#A3300B` on `#FFE3D8`, about 6° of hue from the burnt-orange accent, so it read orange.
  - It is now `#A8161B` on `#FDE3E3` (6.2:1, AA).
  - The PDF colours Easy, Moderate and Hard with the same tokens (`DIFFICULTY_COLORS` in `paper-pdf.tsx`).
- **Answer key:**
  - Papers with answers get a "Show answer key" `btn-ghost` after the paper, with `aria-expanded` and `aria-controls="answer-key"`.
  - Collapsed, `#answer-key` is empty: the answers aren't in the DOM at all.
  - Expanded, an "Answer key" card groups the answers by section title, numbered to match the questions (`ol start`), with "No answer given" where needed, plus a "Download answer key" `btn-ghost`.
  - Papers without answers show one muted line: "This paper came without answers. Regenerate it to get an answer key."
- **PDFs (`lib/paper-pdf.tsx`):**
  - `PaperMeta` gains `schoolName` and `durationMinutes`.
  - A shared `PaperHeader`: school (if any), title, then the same row as the page, centred.
  - `PaperDocument` (Download PDF) never prints answers.
  - `AnswerKeyDocument` / `downloadAnswerKeyPdf` produce "<title> — Answer key" as `<slug>-answer-key.pdf`. It has the same header without the student lines, then each section's numbered answers.

## Tests (backend 57, was 55; frontend 171, was 137)

- **Backend (`paperGeneration.test.ts`):**
  - the prompt asks for `answer`, with the MCQ and numerical wording
  - every fallback question has an answer
- **Frontend:**
  - `paper.test.ts`:
    - the answer keys and variants, the order of the keys, `null` cases
    - options under `answers` are not taken as the answer
    - `hasAnswers`, and existing expectations updated with `answer: null`
    - the time helpers (rounding, minimum, no total, chosen time, wording, choices)
    - the answer-key file name
  - `assessment-store.test.ts`:
    - the settings are persisted
    - `setPaperDuration` sets and clears the time
  - `PaperView.test.tsx`:
    - the school name from env and from the store, editing (persisted, Enter), the fallback when cleared, the empty blank
    - the header order
    - the "Class:" label for "8th"
    - the default time, an edited time, a stored time, none when marks are unknown, and plain text without a brief
    - maximum marks
    - the answer key: hidden by default (not in the DOM), the toggle with `aria-expanded`/`aria-controls`, grouping and numbering across sections, "No answer given", the no-answers line
    - "Download answer key" calls `downloadAnswerKeyPdf` with the paper and meta (mocked)
    - Download PDF gets the school, time and class
  - `paper-pdf.test.ts`:
    - The renderer is mocked with plain elements, so documents render to markup.
    - The header includes school, time and marks, in order.
    - Empty school, time and marks are left out.
    - The question paper never prints answers.
    - The answer-key document renders its exact text.
    - The answer key gets its own file name.

## Verification

- `npm run typecheck`, `npm run lint`, `npm test` (backend 57, frontend 171) and `npm run build` pass from the root.
- **Real stack** (your `next dev` :3000, API :4000, and the worker, which `tsx watch` restarted on the new prompt). One free OpenRouter request; 43 of 50 were left before it.
  - Science, Class 8: 3 MCQ, 2 short answer, 1 numerical. It completed with answers on every question: "(c) Carbon", "(b) Evaporation", "(b) Mars", two short model answers, and "Speed = Distance ÷ Time = 150 km ÷ 3 h = 50 km/h."
  - On :3000 the answers were absent until "Show answer key", then listed by section. No console errors.
- **Isolated stack** (torn down afterwards):
  - Setup: Redis in docker on :6380, a `prashna-e2e` database (dropped), and an API and worker on :4100 with no key. The frontend was a production build on :3100 with `NEXT_PUBLIC_SCHOOL_NAME="Delhi Public School, Bokaro Steel City"`.
  - The test paper had 19 questions and 40 marks. Checked in headless Chrome at 1440 px and 360 px:
    - The school showed the env default. It was edited to "St. Xavier's School, Ranchi" and persisted after a reload. Cleared, it fell back to the default.
    - Time allowed defaulted to "1 hour". Changed to "1 hour 30 minutes", it persisted after a reload.
    - Row: Subject: Science · Class 8 · Time allowed · Maximum marks: 40 · Questions: 19. It sits on one line on desktop and wraps to three on a phone.
    - Badge colours: Easy rgb(28,107,69) on rgb(227,244,234), Moderate rgb(132,84,0) on rgb(255,241,214), Hard rgb(168,22,27) on rgb(253,227,227).
    - The answer key was hidden (no answer text in the page) until toggled; `aria-expanded` went from false to true.
    - No horizontal overflow at 360 px, and no console errors.
  - Both PDFs downloaded and are valid (`%PDF-`):
    - `electricity-and-circuits.pdf`: 2 pages, the header with school, time and marks, and 0 answers (checked with `pdftotext`).
    - `electricity-and-circuits-answer-key.pdf`: titled "Electricity and circuits — Answer key", the same header with no student lines, and 19 answers.
- `.next` was rebuilt afterwards with the default env.

## Commits (on `main`, not pushed)

- `9832098` Ask the model for an answer on every question
- `3776183` Read each question's answer in the paper normaliser
- `2f16392` Keep the school name and each paper's time allowed in the store
- `896bcca` Put an editable school name at the top of the paper
- `6843f6b` Work out a paper's default time allowed from its marks
- `f493a94` Lay out the paper header with an editable time allowed
- `a06feff` Make the Hard badge a true red, in the PDF too
- `d37b2cb` Add an answer key that stays hidden until the teacher asks
- `b06a7c5` Print the school and time allowed on the PDF header
- `62dce03` Download the answer key as its own PDF

## Known Issues / Next Steps

- **The prompt never includes the paper's topic.** `buildGenerationPrompt` sends subject, class, due date, question types and notes, but not `assignment.title`. The real paper for "Light and reflection" again came back about matter, friction, planets and speed. Adding the topic to the prompt is a one-line fix, and it should come with the schema-enforcement task.
- `frontend/.env.local` (your local file) has no `NEXT_PUBLIC_SCHOOL_NAME`, so your `next dev` shows the empty school blank until you add it or type a name. It was not changed.
- The school blank needs `field-sizing: content` to fit its text exactly (Chrome and Safari). In Firefox it falls back to `cols` and one row, and long names scroll inside the blank.
- A regenerated paper (Regenerate / Duplicate) starts again from the default time allowed, because `durationMinutes` isn't copied to the new paper.
- Still out of scope: LLM schema enforcement and model fallbacks, a duration field in the brief, a school per paper or account, backend list and delete endpoints, an upload size limit, a regenerate endpoint that reuses the upload, Devanagari in PDFs, and a print stylesheet.
