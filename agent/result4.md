# Task 4 Result (rebuilt as Prashna)

The first Task 4 frontend reproduced the Figma screens, and most of its controls did nothing. It was rebuilt in the chosen "Copilot" direction under a new product name, **Prashna** (Hindi and Sanskrit for "question"). The user flow is unchanged: papers list → new paper → progress → finished paper. Every control on screen now works.

## Design

- AI-first. The teacher briefs Prashna in one sentence with blanks to fill: "Write a [subject] paper on [topic] for [class], due by [date]." Each section of the paper is also a sentence: "[5] [short-answer questions] worth [2] marks each".
- Tokens are in `tailwind.config.ts`:
  - page `#F3F2F8`, ink `#1F1B36`, muted `#625E7C`
  - violet `#5442C0` for anything you can edit
  - burnt orange `#C84500` for the main action, and `#FF5701` as the spark accent
  - difficulty colours for Easy, Moderate and Hard
- Fonts (via `next/font`): Playfair Display for the brief and headings, Figtree for UI text.
- `globals.css` holds the shared `.btn-primary`, `.btn-ghost`, `.icon-btn`, `.card` and `.blank` styles. Blanks use `field-sizing: content`, with a `size` fallback.
- `app/icon.svg` is the Prashna mark. `app/not-found.tsx` is the not-found page.

## Structure (`frontend/src`)

- **Routes** (unchanged):
  - `/` redirects to `/assignments`, the list.
  - `/assignments/new`: the brief, prefilled when opened as `?from=<id>`.
  - `/assignments/[id]/status`: progress.
  - `/assignments/[id]`: the finished paper.
- `components/shell/`:
  - `TopBar`: wordmark, Papers / New paper, and the bell.
  - `NotificationBell`, `Toaster`, and `StoreSync` (rehydrates the store, then follows in-flight papers).
- `components/papers/`:
  - `PapersView`: empty state, search, status filters, and "Show all papers" when nothing matches.
  - `PaperRow`: the action that fits the status (Open / Progress / Try again), plus when each paper was sent.
  - `PaperMenu`: Open, Duplicate as a new paper, and Remove from list with Undo. Arrow keys and Escape work.
  - `StatusGlyph`.
- `components/brief/`:
  - `NewPaper`: prefills from a stored brief.
  - `BriefForm`: sentence blanks, a reserved error line, and the submit flow.
  - `QuestionSentence`, `Stepper`, and `Composer` (notes, plus attach/drop with preview and remove).
- `components/run/RunView`: the brief as the teacher's message, and a timeline: Brief received → In the queue → Writing questions (progress bar) → Paper ready, or Writing stopped with the error. Plus not-found and "check again" states.
- `components/paper/PaperView`: the finished paper.
- `lib/`:
  - `api.ts`, now with `describeApiError`.
  - `assignment-form.ts`: schema, wording helpers, building a submission from a stored brief, and server-issue mapping (`title` maps back to topic).
  - `paper.ts`: normaliser, numbering, file names.
  - `paper-pdf.tsx`: the `@react-pdf/renderer` document, loaded only when Download is clicked.
  - `date.ts`, `use-dismiss.ts`, and `use-resubmit.ts`.
- `store/assessment-store.ts` and `store/toast-store.ts`.

## Behaviour

- **New paper.**
  - Subject, class and due date are required; topic is optional and becomes the paper's title (otherwise "Subject, Class").
  - The due date must be today or later. Up to four kinds of question, each kind used once.
  - Steppers clamp to 1–50 questions and 1–20 marks. Typed values must be whole numbers in range. Totals update live, with correct singular and plural words.
  - Notes are optional (max 1000 characters). One `.pdf`, `.txt` or `.md` file up to 10 MB can be attached; text files show their first three lines.
  - While sending, the form is locked, with a spinner and a double-submit guard. Server `400` issues land on their fields; network and `500` errors show a message and keep the brief.
- **Store.**
  - Each paper keeps its full brief: topic, rows, notes and file name (the file itself isn't kept). Persisted under `prashna-papers`, together with notifications.
  - `syncInFlight` joins the socket room of every queued or writing paper on load and after reconnects. The bell and a toast report papers that finish or fail while you're elsewhere.
  - Each outcome is announced once; outcomes on the page you're watching arrive already read. A late `/status` can't undo a finished job.
- **Regenerate / Try again / Write another version.** These resend the stored brief as a new paper. If the brief had a file, or its due date has passed, the brief opens in the form instead, with a note explaining why.
- **Finished paper.**
  - Fetches `/output` and normalises whatever the model returned: `title`/`name`, any capitalisation of the difficulty level, options listed separately or written into the question, string questions. It never renders the raw response.
  - Shows Name, Roll number and Section lines, sections with instructions, questions numbered across sections, difficulty tags, marks, and a maximum-marks total.
  - Download PDF renders in the browser with built-in PDF fonts. Edit brief, Regenerate, and states for not ready, failed, unreadable, not found and load error are all handled.

## Generation reliability and errors (follow-up)

- **Retries (backend):** each `generatePaper` job gets 3 attempts, waiting 15 s and then 30 s (exponential backoff; `GENERATION_ATTEMPTS` and `GENERATION_RETRY_DELAY_MS`).
  - OpenRouter 400/401/402/403/404 throw `UnrecoverableError`, so they fail at once.
  - Between attempts the paper stays `processing`: the JobState message says "Trying again in 15 s. Attempt 2 of 3." and its `error` holds the cause. Only the last attempt marks it failed and publishes `jobFailed`. Verified against real BullMQ and Redis.
- **Error details (backend):** errors read "OpenRouter request failed with 429: <reason>". The reason is the provider's own message when OpenRouter's is the generic "Provider returned error". Two more: "Could not reach OpenRouter (<code>)" (retried) and "The model's answer was not valid JSON (...)".
- **Wording (frontend):** `lib/job-errors.ts` turns these into what happened and what to do, with the raw text as a Details line.
  - A 429 distinguishes "overloaded at its provider", "today's free requests are used up" and "too many in the last minute".
  - Other errors cover no credit, a rejected key, an unavailable model, provider errors, no connection and unusable answers.
  - The progress page re-checks `/status` every 8 s while queued or writing, so retries are visible.
- **Class wording:** a bare class ("9", "IX") reads "Class 9" in sentences and fallback titles.
- **PDF symbols:** DejaVu Sans regular and bold (`public/fonts`, licence included) are embedded in downloads, so √ π ∠ ≤ ≠ θ Δ ² ₂ print. Checked on a real generated maths paper and on a download from the app.
- **Model:** `backend/.env` now uses `nvidia/nemotron-3.5-super-vl:free`. Both free Gemma models were being rate-limited upstream; Nemotron, ERNIE 5.5 Flash and Particle 1 answered. A real paper generated in about 12 s. The worker reads `.env` only at startup, so restart it after changing the model.
- **Checking the AI limit:** `GET https://openrouter.ai/api/v1/key` (Bearer key) returns `free_model_daily_requests` (used, limit, remaining; resets 00:00 UTC). Free models allow 20 requests a minute; per day, 50 until $10 of credit has been bought, 1000 after. `GET /api/v1/credits` shows the balance (currently 0, so paid models fail with 402).

## Tests (`npm test` in `frontend/`: 11 files, 127 tests; backend 46 tests)

- `assignment-form.schema` / `assignment-form.helpers`: validation messages, topic, totals, FormData (title from the topic), stored-brief round trip, wording, server-issue mapping, API error wording, dates (relative and "sent"), file helpers.
- `paper`: the normaliser, model variants, inline options (and two-part questions left alone), numbering, file names.
- `assessment-store`:
  - persistence (list and notifications only), remove and restore
  - socket handlers registered once; `/status` fetched after the join ack
  - notifications, toasts and quiet updates
  - in-flight sync, reconnect re-join, no status downgrade, 404
- `BriefForm`: rows and disabled duplicates, clamping, typed-number errors, totals, file rejections and preview, missing-fields line, the loading lock, a real submit (FormData and store), server 400, 500 and network errors, prefill from `?from=`.
- `RunView`: queued, writing, ready over the socket, failed with Try again (resubmits), file briefs routed to the form, not found, check again, unwatch on unmount.
- `PapersView`: empty state, per-status actions, search and filters with reset, menu links, keyboard, remove with undo, Escape.
- `NotificationBell`: unread count, links, mark read / mark all, empty state, outside click.
- `PaperView`: the rendered paper, PDF download (mocked), regenerate, not ready, unreadable, not found, retry.

## Verification

- `frontend/`: `npm run typecheck`, `npm run lint`, `npm test` (103) and `npm run build` pass. Root `npm test` passes (backend 28, frontend 103).
- End to end in headless Chrome at desktop (1440 px) and phone (375 px) widths, against a temporary isolated stack. That stack was: its own Redis on port 6380, a `prashna-e2e` MongoDB database, and an API and worker on :4100 with no OpenRouter key, so the backend's placeholder paper completed the jobs. All of it was torn down afterwards.
  - Empty state → validation line → full brief with an attachment → progress → **completed** → finished paper with sections, difficulty tags and student lines.
  - **Real PDF downloaded** (`electricity-and-circuits.pdf`, valid `%PDF`).
  - Regenerate (opened the form, since the brief had a file) → second paper → list → bell → menu Duplicate / Remove / Undo → filters → unknown id shows "Paper not found".
  - No console errors. No horizontal overflow at 360 px on any page.
- The user's own `next dev` on :3000 serves the new UI with no console errors.

## Known Issues / Next Steps

- Free models can still be overloaded upstream for longer than the retries wait. Model fallbacks (several models in the `models` array, so OpenRouter tries the next) would help.
- The backend still doesn't enforce the LLM output schema (see `result3.md`). The frontend normaliser copes with common drift, and shows "can't show this paper" plus Regenerate when there are no usable sections.
- Papers live only in this browser's localStorage; the backend has no list or delete endpoints. "Remove from list" is local only.
- Regenerate can't resend an attached file, because files aren't kept in the browser. A backend regenerate endpoint that reuses the stored upload would fix this.
- The backend sends no "processing" socket event, so a page shows "In the queue" until the job finishes (or a reconnect or reload refreshes it).
- The PDF font covers Latin, Greek, Cyrillic and maths symbols, but not Devanagari. Hindi papers would need a Devanagari font and proper text shaping.
- Firefox shows its own calendar button inside the date blank.
