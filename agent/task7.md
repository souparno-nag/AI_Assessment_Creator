# Task 7

Regenerate a paper in place: the same paper, a new job, with progress shown again until the new version lands. Give each difficulty badge a small icon, so the level doesn't rest on colour alone, in the PDF too. If time permits, show a mock signed-in teacher, "John Doe".

## What already exists (read `agent/result6.md` first, then `result5.md`)

- **Frontend (Next.js 16 App Router, React 18, Tailwind 3, Zustand).** The product is **Prashna**.
  - The output page is **`/assignments/[id]`** (`components/paper/PaperView.tsx`). The progress page is `/assignments/[id]/status` (`components/run/RunView.tsx`).
  - **Do not** add a `pages/` directory or an `/output` route.
- **PDF download is already done** (Task 4, extended in Task 6):
  - `lib/paper-pdf.tsx` uses `@react-pdf/renderer`. `PaperDocument` mirrors the page: school, title, the header row, student lines, sections, difficulty and marks.
  - `downloadPaperPdf` renders a blob in the browser and triggers the download. The answer key has its own PDF (`AnswerKeyDocument`).
  - This task only adds the difficulty icon to the PDF (step 4). Don't rebuild the PDF.
- **Regenerate today** (`lib/use-resubmit.ts`, used by Regenerate on the paper page, Try again on the progress page, and Try again on a failed list row):
  - It resends the stored brief with `POST /api/assignments`, which makes a **new** paper with a new id.
  - When the brief had a file, or its due date has passed, it opens the brief form instead. The browser doesn't keep the file, so it can't be resent.
  - It needs the brief in this browser's store, so it is hidden for papers this browser doesn't know.
- **Backend:**
  - `POST /api/assignments` extracts the upload's text **at request time** and passes it in the job data (`extractedText`). It is **not stored**.
  - `uploadedFileUrl` is multer's extension-less path. `extractUploadedText` needs the original name or mime type, so the stored path alone can't be re-read reliably.
  - `Assignment` has `status`, `jobId` and `generatedPaper`. `JobState` is keyed by `jobId`.
  - The worker (`workers/generatePaperJob.ts`) writes the assignment's status and paper by `assignmentId`. The failure handler does too.
- **Store guards that will fight an in-place regenerate:**
  - `setCurrentStatus` refuses to move a finished paper back to pending or processing (`isStale` / `nextStatus`). That was right until now, because a finished job never restarted.
  - Notifications have the id `<assignmentId>:<kind>`, so a second "completed" for the same paper would be dropped as a duplicate.
- **Difficulty badges:** `DifficultyTag` in `PaperView.tsx`, with the tokens `easy`, `moderate` and `hard` (Hard became a true red in Task 6). The PDF colours the label with `DIFFICULTY_COLORS`.
- **Users:** there are none. `Assignment.userId` exists in the schema but is unused.

## Steps

1. **Backend: `POST /api/assignments/:id/regenerate`**
   - Returns 404 for an unknown or malformed id (use `findAssignment`).
   - Returns 409 `{ error: "This paper is still being written" }` when the status is `pending` or `processing`. Only `completed` or `failed` papers can be regenerated.
   - Otherwise:
     - Choose a new `jobId` (`randomUUID`).
     - Create its `JobState` (`pending`, 0, "Generation job queued").
     - Set the assignment's `status: "pending"` and `jobId`.
     - Queue `generatePaper` with the same job options as a new paper.
     - Answer `202 { assignmentId, jobId }`.
     - If queueing fails, mark the assignment and its JobState failed, exactly as `POST /api/assignments` does.
   - Keep `generatedPaper` until the new job replaces it. `/output` already reports the status, so the page won't show the old paper while the new one is being written, and a failed regenerate loses nothing on the server.
   - **Reference text:**
     - Store the extracted upload text on the assignment at creation, as a new `referenceText` field (`select: false`, so `/output` never returns it).
     - Regenerate reuses it. Assignments created before this change have none, so they regenerate without reference text.
     - Don't try to re-parse `uploadedFileUrl`.
   - **Stale jobs:**
     - In `processGeneratePaperJob` and `handleGeneratePaperFailure`, a job whose id is no longer the assignment's `jobId` writes nothing to the assignment and publishes nothing. Its JobState can still be updated.
     - Log it as "Ignoring job <id>: assignment <id> has a newer job".
   - Don't touch `POST /api/assignments` beyond storing `referenceText`.

2. **Frontend API and store**
   - `regenerateAssignment(id)` in `lib/api.ts` (`POST`, returns `{ assignmentId, jobId }`), with `ApiError` as elsewhere.
   - A store action, e.g. `restartAssignment(id)`, called after a successful regenerate:
     - It **explicitly** resets the list entry to `pending`, clears `startedAt`, `finishedAt` and `error`, and resets `current` when it is the watched paper.
     - It bypasses the "no downgrade" guard on purpose. The guard itself stays for late `/status` replies and late events.
   - Notifications: each run of a paper must be able to announce its own outcome.
     - Keep a run id on the summary (the `jobId` from the create and regenerate responses), and use `<assignmentId>:<runId>:<kind>` as the notification id.
     - Entries stored before this change, with no run id, keep the old id format.
   - Keep `durationMinutes` and the brief on the summary: it is the same paper.

3. **Regenerate and Try again use the endpoint**
   - **Paper page, Regenerate:**
     - Call the endpoint. While the request is in flight, the button shows the spinner (as now).
     - On success, call `restartAssignment` and `router.push("/assignments/<id>/status")`. The progress page then shows the skeleton and the live stages again, and lands back on the finished paper when it is done.
     - On an error, show a toast (`describeApiError`; a 409 shows its message) and stay put.
   - **Progress page Try again, and the failed list row's Try again:** the same call on the same id. These stay on, or go to, that paper's progress page.
   - Because the server reuses the stored brief and reference text:
     - Papers with an attached file and past due dates regenerate directly. The "opens the brief form instead" fallback is removed for these actions.
     - Regenerate also works for a paper this browser has no stored brief for. Show the button whenever the paper loaded. Without a summary, the list is left unchanged.
   - **Edit brief and Duplicate are unchanged.** They still open the form and make a new paper.
   - Replace `use-resubmit.ts` with a `use-regenerate.ts` hook, and delete whatever is left unused (`submissionFromSummary`, if nothing else needs it).
   - Check that `RunView`'s redirect guard (`redirectedFor`, keyed on the id) still redirects on the second completion of the same id. Navigating from the paper page remounts it, but cover it with a test.

4. **Difficulty icons**
   - `DifficultyTag` gets a small leading icon, `aria-hidden`, in the badge's colour, with the label text unchanged. Use lucide's signal bars, so the level reads by shape as well as colour: `SignalLow` for Easy, `SignalMedium` for Moderate, `SignalHigh` for Hard, at `h-3.5 w-3.5`.
   - The badge stays one line on phones at 360 px. Check that the marks column still sits at the right edge, as fixed in Task 5's skeleton.
   - **PDF:** draw a matching three-bar meter before the label, with `View` rectangles or react-pdf `Svg`. Use 1, 2 or 3 filled bars of rising height in `DIFFICULTY_COLORS`, with the rest in a light grey. Keep the label text.

5. **Mock signed-in teacher (optional; only if everything above is done and verified)**
   - **No NextAuth and no auth backend.** `lib/current-user.ts` exports `CURRENT_USER = { name: "John Doe", initials: "JD" }`.
   - `TopBar` shows it at the right, next to the bell: a round violet-soft avatar with the initials, and the name from `sm` up. Add `aria-label="Signed in as John Doe"`. There is no menu, since there is nothing to do with it yet.
   - Nothing else changes: no `userId` on requests, no per-user data.

6. **Tests**
   - **Backend** (`app.integration.test.ts`, with mongodb-memory-server and a mocked queue):
     - regenerate on a completed paper: 202, new `jobId` on the assignment, `pending`, a new JobState, queued with `referenceText` as `extractedText`, old `generatedPaper` kept
     - a failed paper can be regenerated
     - 409 while pending or processing
     - 404 for unknown and malformed ids
     - a queue failure marks it failed
     - `referenceText` is stored at creation and absent from `/output`
   - **Backend** (`generatePaperJob.test.ts`): a stale job (id ≠ the assignment's `jobId`) writes nothing to the assignment and publishes nothing, on success and on final failure.
   - **Frontend:**
     - `assessment-store.test.ts`:
       - `restartAssignment` resets a completed paper to pending (and `current` when watched)
       - a late `/status` after that still can't downgrade a newly completed run
       - a second completion of the same paper creates a second notification
       - old-format notification ids still load
     - `PaperView.test.tsx`:
       - Regenerate calls the endpoint (not `createAssignment`), resets the store and pushes to the progress page
       - 409 and network error toasts
       - shown without a stored brief
       - the difficulty icons render, `aria-hidden`, with the labels unchanged
     - `RunView.test.tsx`:
       - Try again calls the endpoint for the same id
       - a file brief no longer opens the form
       - the redirect fires again after a regenerated run completes
     - `PapersView.test.tsx`: a failed row's Try again calls the endpoint.
     - `paper-pdf.test.ts`: the difficulty meter renders, with the right number of filled bars.
     - If step 5 is done: `TopBar` shows "John Doe" with the label.
   - Replace or remove the old `useResubmit` tests that no longer apply. Don't leave them skipped.

## Out of Scope (later tasks)

- Real authentication (NextAuth, sessions, accounts) and per-user data.
- Enforcing the LLM output schema (Zod, a repair retry) and model fallbacks. (The topic missing from the prompt, a known issue in `result6.md`, was fixed separately in `2c831d4`.)
- Keeping or browsing earlier versions of a regenerated paper.
- Backend list and delete endpoints, and a server-side upload size limit.
- A duration field in the brief form, Devanagari in PDFs, and a print stylesheet.

## Notes

1. Match the established UI:
   - Tokens are in `tailwind.config.ts`. Violet is for anything editable. Burnt orange (`btn-primary`) is for the main action only, so Download PDF stays the one primary action on the paper page and Regenerate stays `btn-ghost`.
   - Playfair Display for headings, Figtree for text.
   - Plain, sentence-case copy.
   - `globals.css` has `btn-primary`, `btn-ghost`, `icon-btn`, `card` and `.blank`.
2. Known gotchas:
   - Next 16 page `params` is a Promise.
   - `next lint` no longer exists; use `eslint .`.
   - The React Compiler lint rules flag reading refs during render and `setState` in effects.
   - The store skips hydration (`StoreSync` rehydrates after mount). Read stored values only once `useStoreHydrated()` is true.
   - `NEXT_PUBLIC_*` values are inlined at build time.
   - Tailwind emits colour utilities in its own order, so never combine two background classes on one element and rely on order.
   - The worker reads `backend/.env` only at startup. Under `npm run dev:worker` (`tsx watch`) it restarts when its source changes, and the API restarts the same way.
3. AI setup:
   - `OPENROUTER_MODEL=nvidia/nemotron-3.5-super-vl:free`.
   - Free tier: 50 requests a day. `GET https://openrouter.ai/api/v1/key` shows what's used.
   - Use **one** real request: regenerate an existing completed paper on the user's stack, and check that it comes back as a new version on the same id.
   - For everything else, use the isolated stack from `result5.md`/`result6.md` with an empty `OPENROUTER_API_KEY`:
     - Redis in docker on :6380 (`docker run --rm -p 6380:6379 redis:7-alpine`), a `prashna-e2e` database, API and worker on :4100, and a frontend production build on :3100.
     - Tear it down by explicit PID afterwards, drop the database, and rebuild `.next` with the default env.
   - The user's own stack (`next dev` :3000, API :4000, worker) stays running; don't stop it.
   - Browser checks: `playwright-core` installed in the session scratchpad, with `/usr/bin/google-chrome` headless. `agent-browser` is not installed.
4. `npm run typecheck`, `npm run lint`, `npm test` and `npm run build` must pass in both packages. Then check in the browser at desktop and phone widths:
   - Regenerate a completed paper. The progress page shows the skeleton and stages again, lands on the new version at the same URL, and the bell announces it.
   - Regenerate a paper with an attached file: it goes straight to progress, not the form.
   - Regenerate while one is running gives a 409 (call it directly; the button isn't reachable then).
   - Try again on a failed paper. To make one fail, stub the worker's `fetch` as in `result5.md`.
   - The difficulty icons on the page and in a downloaded PDF.
   - The mock user, if done.
   - No console errors, and no horizontal overflow at 360 px.
5. **Commits:** commit after every meaningful change, however small. For example: backend `referenceText`, the regenerate endpoint, the stale-job guard, the store action and notification ids, the regenerate hook and buttons, the icons, the PDF meter, the mock user.
   - Match the existing message style: an imperative subject and a bulleted body.
   - Never mention Claude, and don't add co-author or "Generated with" lines.
   - Commit to `main`; don't push.
6. When finished, write the project's current state to `agent/result7.md` and commit it.
7. Don't overthink, and make no mistakes.
