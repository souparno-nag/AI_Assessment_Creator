# Task 5

Make the progress page live: real progress from the worker, a 2-second REST fallback, a waiting skeleton, and an automatic move to the finished paper when it is ready.

## What already exists (read `agent/result4.md` first)

- **Frontend (Next.js 16 App Router, React 18, Tailwind 3, Zustand):** the product is **Prashna**, and the routes are:
  - `/assignments`: the papers list.
  - `/assignments/new`: the sentence-style brief; `?from=<id>` prefills it.
  - `/assignments/[id]/status`: the progress page, `app/assignments/[id]/status/page.tsx`, which renders `components/run/RunView.tsx`.
  - `/assignments/[id]`: the finished paper, `components/paper/PaperView.tsx`, with PDF download, Regenerate and Edit brief. **This is the "output" page.** There is no `/output` route, and none should be added.
- **Socket:** `src/lib/socket.ts` is the single shared socket.io client. `src/store/assessment-store.ts` owns it:
  - `connectSocket()` registers `connect`, `disconnect`, `jobCompleted` and `jobFailed` once.
  - `watchAssignment(id)` emits `joinAssignment` (the server puts the socket in room `assignment:<id>`), then fetches `/status` once after the ack.
  - `syncInFlight()` follows every queued or writing paper.
  - `setCurrentStatus()` never moves a finished job back to pending or processing.
- **RunView today:**
  - The brief bubble, then a timeline: Brief received → In the queue → Writing questions (progress bar) → Paper ready / Writing stopped.
  - Plain-language errors (`lib/job-errors.ts`), with a Details line.
  - It re-checks `/status` every **8 s** (`STATUS_POLL_MS`) while queued or writing.
  - On completion it shows "Open paper" and does **not** redirect.
- **Backend:**
  - `POST /api/assignments`, `GET /api/assignments/:id/status` (`{ assignmentId, status, progress, message, error }`) and `GET /api/assignments/:id/output`.
  - The worker (`workers/generatePaperJob.ts`) sets `processing` at 25%, calls OpenRouter, then sets `completed` at 100%.
  - Each job gets 3 attempts with backoff. Between attempts it stays `processing`: the JobState message reads "Trying again in 15 s. Attempt 2 of 3." and its `error` holds the cause.
  - Events go from the worker to the API over Redis pub/sub (`lib/notifications.ts`, channel `assignment-job-events`). The API emits `jobCompleted { assignmentId, output }` and `jobFailed { assignmentId, error }` to the room.
  - **There is no progress event yet.**

## Steps

1. **Backend: publish progress**
   - Add a `progress` job event to `lib/notifications.ts`: `{ type: "progress", assignmentId, status: "processing", progress, message, error }`. The subscriber relays it to the room as **`jobProgress`** with the same fields minus `type`. Malformed messages stay ignored.
   - In `processGeneratePaperJob`, report a few real stages, not a timer. At each one, update JobState, call `job.updateProgress(n)` and publish `progress`:
     - 10: "Reading the brief"
     - 25: "Writing questions"
     - 80: "Checking the paper"
     - 100: completed, as now
   - Use 80 only after the model has answered and parsing has begun.
   - In `handleGeneratePaperFailure`, a non-final attempt also publishes `progress`, carrying the retry message and its cause.
   - Keep publishing best-effort. A failed publish must not fail the job; log it instead.

2. **Frontend store**
   - Register a `jobProgress` handler in `connectSocket()`, still once only. It calls `setCurrentStatus({ assignmentId, status, progress, message, error })`.
   - The existing rule still holds: a late progress event never undoes `completed` or `failed`.
   - Keep using the shared socket. Don't create a second connection in the page.

3. **Progress page (`RunView`)**
   - **Redirect on completion:** when the watched paper becomes `completed`, whether by `jobCompleted`, `jobProgress` reaching 100, or a `/status` response, call `router.replace(\`/assignments/${id}\`)`.
     - Use `replace`, so Back doesn't return to a finished progress page.
     - Opening the progress page of an already-finished paper redirects too.
     - Redirect once only. A ref or effect guard is fine, but don't call `setState` in an effect: the lint rule `react-hooks/set-state-in-effect` is on.
   - **Failure:** `jobFailed` keeps showing the failure step with the plain-language reason, the Details line, and the Try again and Edit brief actions. Don't redirect.
   - **REST fallback:** poll `/status` every **2 s** (`STATUS_POLL_MS = 2000`) while queued or writing.
     - Stop once finished.
     - Pause while the tab is hidden (`document.visibilityState`), and check once straight away when it becomes visible again.
     - Polling and socket events go through the same `setCurrentStatus`, so they can't disagree.
   - **Progress bar:** drive it from `current.progress`, keeping `role="progressbar"` with `aria-valuenow`.
     - Animate the width between values (respecting `prefers-reduced-motion`).
     - While queued, show an indeterminate bar.
     - Under the bar, show the stage message and the percentage.
   - **While waiting** (queued or writing):
     - Show a skeleton of the paper below the timeline: a title bar, the Name / Roll number / Section lines, and a few section and question placeholders. Use `animate-pulse` on `bg-violet-soft`, marked `aria-hidden`.
     - Show the message **"Your question paper is being generated by AI…"**. Keep the existing "You can leave this page. The bell tells you when it's done." line.
   - Leave the brief bubble, the not-found state and the "Check again" (load error) state as they are.

4. **Tests**
   - Backend:
     - `processGeneratePaperJob` publishes progress at each stage in order, and still completes with publishing mocked.
     - A failing publish doesn't fail the job.
     - A non-final failure publishes progress with the retry message.
     - `socket.test.ts` (ioredis-mock pattern): `jobProgress` reaches the room's client only, and malformed progress messages are ignored.
   - Frontend (mock `socket.io-client` with `src/test/fake-socket.ts`):
     - The store applies `jobProgress`, and a late `jobProgress` after `jobCompleted` doesn't downgrade.
     - `RunView`:
       - redirects with `replace` on `jobCompleted`, on `/status` completed, and when opened for an already-finished paper (mock `next/navigation`)
       - doesn't redirect on failure
       - polls every 2 s (fake timers with `shouldAdvanceTime`) and stops when finished
       - pauses while hidden and resumes when visible
       - shows the skeleton and message while waiting
       - updates the progress bar's `aria-valuenow` from a `jobProgress` event
     - Update existing tests that expect "Open paper" on the progress page: completion now redirects.

## Out of Scope (later tasks)

- Enforcing the LLM output schema in the backend (Zod, normalisation, one repair retry). The frontend normaliser (`lib/paper.ts`) copes for now.
- Model fallbacks (several models in OpenRouter's `models` array).
- Backend list and delete endpoints (the list is still localStorage-only), a server-side upload size limit, and a regenerate endpoint that reuses the stored upload.
- Devanagari (Hindi) text in PDFs.

## Notes

1. Match the established UI:
   - The tokens in `tailwind.config.ts`: violet for anything editable, burnt orange (`btn-primary`) for the main action.
   - Playfair Display for headings and Figtree for text.
   - Plain, sentence-case copy that says what happened and what to do.
   - `globals.css` has the `btn-primary`, `btn-ghost`, `icon-btn` and `card` classes.
2. Known gotchas:
   - Next 16 page `params` is a Promise.
   - `next lint` no longer exists; use `eslint .`.
   - The React Compiler lint rules flag reading refs during render and `setState` in effects.
   - A bare Tailwind `before:` class adds an empty `::before` (see the RunView timeline).
   - The worker reads `backend/.env` only at startup, so restart `npm run dev:worker` after changing it.
3. AI setup:
   - `OPENROUTER_MODEL=nvidia/nemotron-3.5-super-vl:free` is currently working; both free Gemma models were rate-limited upstream.
   - Free tier: 50 requests a day, and `GET https://openrouter.ai/api/v1/key` shows what's used.
   - For local runs that shouldn't spend requests, use an isolated backend with an empty `OPENROUTER_API_KEY`, which makes the backend write placeholder papers.
4. `npm run typecheck`, `npm run lint`, `npm test` and `npm run build` must pass in both packages. Then check in the browser at desktop and phone widths, against the real stack: the progress bar moves through the stages, the page lands on the paper by itself, and a failure stays on the page with the reason.
5. **Commits:** commit after every meaningful change, however small (for example: backend progress events, then the store handler, then the RunView changes). Match the existing message style: an imperative subject and a bulleted body. Never mention Claude, and don't add co-author or "Generated with" lines. Commit to `main`; don't push.
6. When finished, write the project's current state to `agent/result5.md`.
7. Don't overthink, and make no mistakes.
