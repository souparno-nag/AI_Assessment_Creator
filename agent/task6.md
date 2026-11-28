# Task 6

Finish the output page as a real exam paper: a configurable school header, subject, class, time allowed and maximum marks, the student lines, sections with difficulty badges, and an answer key that stays hidden until the teacher asks for it.

## What already exists (read `agent/result5.md` first, then `result4.md`)

- **Frontend (Next.js 16 App Router, React 18, Tailwind 3, Zustand).** The product is **Prashna**.
  - The output page is **`/assignments/[id]`**: `app/assignments/[id]/page.tsx` renders `components/paper/PaperView.tsx`.
  - **Do not** add a `pages/` directory or an `/output` route. The App Router is in use, and the paper page is the output page.
- **PaperView today:**
  - Fetches `GET /api/assignments/:id/output` (`lib/api.ts`, `getAssignmentOutput`). The model's JSON goes through `normalizePaper` (`lib/paper.ts`), and the raw response is never rendered.
  - Header: the title (topic, or "Subject, Class"), then Subject, Class, Questions and Maximum marks. `totalMarks` is the sum of question marks, or `null` if any question has none.
  - Name / Roll number / Section lines (`STUDENT_FIELDS`), display only.
  - Sections, each with a title, instructions and questions numbered across sections (`sectionStartNumbers`). Options are listed a–d; each question has a difficulty tag (`DIFFICULTY_STYLES`: `easy` / `moderate` / `hard` tokens) and its marks.
  - Actions: Papers, Edit brief, Regenerate, Download PDF (`lib/paper-pdf.tsx`, `@react-pdf/renderer`, DejaVu Sans embedded).
  - States: loading, not ready (links to progress), failed, unreadable, not found, load error.
- **Store:** each paper's brief is in `assignments` (persisted under `prashna-papers`): subject, class, topic, rows, notes, dates. There is no settings slice yet.
- **Backend:**
  - `lib/paperGeneration.ts` builds the prompt (`buildGenerationPrompt`) and parses the model's JSON (`parseGeneratedPaperResponse` checks only that `sections` is an array).
  - The JSON asks for `studentInfoFields` and `sections`; each question has `prompt`, `type`, `marks` and `difficulty`.
  - **The model is not asked for answers today**, and `createFallbackPaper` has none.

## Steps

1. **Backend: ask for answers**
   - In `buildGenerationPrompt`, ask for an `answer` on every question: the correct option (letter and text) for multiple choice, a short model answer or the key points otherwise, and the final value with its working for numericals. Keep it to strict JSON, as now.
   - Give `GeneratedPaper`'s question type an optional `answer: string`.
   - `createFallbackPaper` (used when there is no API key) includes a placeholder `answer` on every question, so local runs can show the key.
   - Don't add schema enforcement (Zod, repair retries). That is still a later task.

2. **Normaliser (`lib/paper.ts`)**
   - `PaperQuestion` gains `answer: string | null`. Read it from `answer`, `answers` (joined), `solution`, `correctAnswer`, `correct_answer` or `correctOption`, trimmed, in that order. Anything else gives `null`.
   - `Paper` gains `hasAnswers` (true when at least one question has an answer).
   - Existing papers without answers must still render exactly as now.

3. **School name**
   - Default from `NEXT_PUBLIC_SCHOOL_NAME`. Add it to `frontend/.env.example` with the Figma's example, "Delhi Public School, Bokaro Steel City".
   - The teacher can change it on the paper page: the school line is a violet `.blank`, like the brief's blanks, with the placeholder "Your school's name".
     - Store it once per browser in a small persisted `settings` slice (`schoolName`), not per paper.
     - An empty value falls back to the env default. If both are empty, the printed header (and PDF) leaves the school line out, while the page still shows the empty blank.
   - It is centred at the top of the paper, in Playfair Display, above the title.

4. **Time allowed**
   - Default: 1.2 minutes per mark, rounded **up** to the next 15 minutes, with a minimum of 15 (20 marks → 30 min, 50 marks → 60 min). Put this in a tested helper in `lib/paper.ts`.
   - Show it as "Time allowed: 1 hour 30 minutes" (plain words, singular and plural correct).
   - The teacher can change it per paper on the paper page with a violet minutes blank (15–300, steps of 15). Store it on that paper's summary as `durationMinutes`. If unset, the default applies.
   - If `totalMarks` is `null`, show no time unless the teacher has set one.
   - A duration field in the brief form is out of scope.

5. **Header layout**
   - Order: school; title; then a row of Subject, Class (`classPhrase` wording), Time allowed and Maximum marks. Maximum marks is the sum, shown only when known; Questions moves to the end of the row. Then the student lines (unchanged).
   - On phones the row wraps cleanly, with no horizontal scroll at 360 px.

6. **Difficulty badges**
   - Keep the `DifficultyTag` component and the tokens: Easy green, Moderate amber/yellow, Hard red.
   - Check that Hard reads as red next to the burnt-orange accent. If it reads orange, move the `hard` token to a red with AA contrast on its `soft` background, and update the PDF to match.

7. **Answer key**
   - Only when `paper.hasAnswers`: after the last section, a "Show answer key" toggle (`btn-ghost`, `aria-expanded`, `aria-controls`), collapsed by default. **Answers must never be visible by default.**
   - Expanded, an "Answer key" section follows: grouped by section title, numbered to match the questions, answer text only (no question text). Questions without an answer read "No answer given".
   - When the paper has no answers (older papers), show one muted line: "This paper came without answers. Regenerate it to get an answer key."
   - **PDF:** Download PDF stays the question paper only. When the key is shown, a second action, "Download answer key" (`btn-ghost`), makes a separate PDF titled "<title> — Answer key" (file name `<slug>-answer-key.pdf`), with the same header (no student lines).

8. **Tests**
   - Backend:
     - The prompt asks for `answer`.
     - The fallback paper has an answer on every question.
   - Frontend:
     - `paper.test.ts`:
       - answer keys and their variants, `hasAnswers`, papers without answers unchanged
       - the time-allowed helper (rounding, minimum, wording)
     - `PaperView.test.tsx`:
       - the school name from env and from the store, editing it, and the header leaving it out when empty
       - the time allowed (default, edited, none when marks are unknown)
       - maximum marks
       - the answer key: hidden by default, toggle and `aria-expanded`, numbering across sections, "No answer given", and the no-answers line
       - "Download answer key" calls the PDF helper with the key (mocked)
     - `paper-pdf.test.ts`: the answer-key document renders, and the header includes school, time and marks.

## Out of Scope (later tasks)

- Enforcing the LLM output schema in the backend (Zod, normalisation, one repair retry) and model fallbacks.
- A duration field in the brief form; school name per paper or per account (there are no accounts).
- Backend list and delete endpoints, a server-side upload size limit, and a regenerate endpoint that reuses the stored upload.
- Devanagari (Hindi) text in PDFs.
- Print stylesheet for browser printing (the PDF is the print path).

## Notes

1. Match the established UI:
   - The tokens in `tailwind.config.ts`: violet for anything editable, burnt orange (`btn-primary`) for the main action only, so Download PDF stays the one primary action.
   - Playfair Display for headings and Figtree for text.
   - Plain, sentence-case copy.
   - `globals.css` has `btn-primary`, `btn-ghost`, `icon-btn`, `card` and `.blank`.
2. Known gotchas:
   - Next 16 page `params` is a Promise.
   - `next lint` no longer exists; use `eslint .`.
   - The React Compiler lint rules flag reading refs during render and `setState` in effects.
   - The store skips hydration (`StoreSync` rehydrates after mount). Read stored values only once `useStoreHydrated()` is true, so server and client HTML match.
   - `NEXT_PUBLIC_*` values are inlined at build time.
   - Tailwind emits colour utilities in its own order (`.bg-surface` after `.bg-bad`), so never combine two background classes on one element and rely on order.
   - The worker reads `backend/.env` only at startup; under `npm run dev:worker` (`tsx watch`) it restarts when its source changes.
3. AI setup:
   - `OPENROUTER_MODEL=nvidia/nemotron-3.5-super-vl:free`.
   - Free tier: 50 requests a day; `GET https://openrouter.ai/api/v1/key` shows what's used.
   - Use one real request to check that answers come back. For everything else, use an isolated backend with an empty `OPENROUTER_API_KEY`, which writes the placeholder paper (now with answers). The pattern is in `result5.md`: Redis :6380, `prashna-e2e` database, API and worker :4100, frontend build :3100. Tear it down afterwards and rebuild `.next` with the default env.
   - The user's own stack (`next dev` :3000, API :4000, worker) stays running; don't stop it.
4. `npm run typecheck`, `npm run lint`, `npm test` and `npm run build` must pass in both packages.
   - Then check in the browser at desktop and phone widths: the school name edits and persists after a reload, the time allowed defaults and edits, the badges read green / amber / red, and the answer key stays hidden until toggled.
   - Download both PDFs and confirm they are valid and the key is not in the question paper.
5. **Commits:** commit after every meaningful change, however small (for example: backend answers, then the normaliser, then the school name, the time allowed, the answer key, the PDFs). Match the existing message style: an imperative subject and a bulleted body. Never mention Claude, and don't add co-author or "Generated with" lines. Commit to `main`; don't push.
6. When finished, write the project's current state to `agent/result6.md`.
7. Don't overthink, and make no mistakes.
