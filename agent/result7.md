# Task 7 Result (regenerate in place, difficulty icons, mock teacher)

Regenerate now writes the same paper again: same id, a new job. The progress page shows the queue, the skeleton and the stages again, then lands back on the new version. Difficulty badges have signal-bar icons, and the PDF has a matching meter. A mock signed-in teacher, John Doe, is in the top bar. Everything in `result6.md` and earlier still holds unless it is changed below.

## Backend

- **Reference text.**
  - `POST /api/assignments` stores the upload's extracted text on the assignment as `referenceText` (`select: false`, so `/output` and other reads never return it). This is the only change to that route.
  - Assignments created before this change have none, so they regenerate without reference text. `uploadedFileUrl` is never re-parsed.
- **`POST /api/assignments/:id/regenerate`** (`app.ts`):
  - 404 for an unknown or malformed id (`findAssignment`).
  - 409 `{ error: "This paper is still being written" }` while the paper is `pending` or `processing`.
  - For a `completed` or `failed` paper, it:
    - chooses a new `jobId`
    - creates its JobState (`pending`, 0, "Generation job queued")
    - sets the assignment to `pending` with that `jobId`
    - queues `generatePaper` with `{ assignmentId, extractedText: referenceText }` and `{ jobId }`, the same options as a new paper
    - answers `202 { assignmentId, jobId }`
  - The status check is part of the update (`findOneAndUpdate` filtered on `completed`/`failed`). If two requests race, the loser removes its JobState and gets 409.
  - If queueing fails, the assignment and the new JobState are marked failed, as on create (500).
  - `generatedPaper` is kept until the new job replaces it. `/output` reports `pending`, so the page doesn't show the old paper meanwhile, and a failed regenerate loses nothing on the server.
- **Stale jobs** (`workers/generatePaperJob.ts`). A job whose id is no longer the assignment's `jobId` writes nothing to the assignment and publishes nothing. Its own JobState is still updated. Each case logs `Ignoring job <id>: assignment <id> has a newer job`.
  - **Replaced before it starts:** it returns `null` at once, without calling the model.
  - **Replaced while it runs:** the assignment writes (`processing`, then the paper and `completed`) are conditional on `{ _id, jobId }`, so they can't overwrite the newer run. Stage events check before publishing.
  - **`handleGeneratePaperFailure`:** a stale job records the retry or final failure in its JobState only. It doesn't mark the assignment failed and publishes neither progress nor failed.

## Frontend

- **API:** `regenerateAssignment(id)` (`POST`, returns `{ assignmentId, jobId }`; type `RegenerateAssignmentResponse`), with `ApiError` as elsewhere. `describeApiError` shows a 409's message as is.
- **Store:**
  - `AssignmentSummary.runId` holds the job id of the paper's latest run. The brief form sets it from the create response.
  - `restartAssignment(id, runId)`, called after a successful regenerate:
    - It explicitly sets the list entry to `pending` with the new `runId` and drops `startedAt`, `finishedAt` and `error`.
    - It keeps the brief, title and `durationMinutes`: it is the same paper.
    - It resets `current` (pending, 0, "Generation job queued", no error) when that paper is watched.
    - Without a summary, the list is unchanged.
    - It passes the no-downgrade guard on purpose. `isStale`/`nextStatus` still apply to late `/status` replies and events.
  - Notifications are `<assignmentId>:<runId>:<kind>`, so each run announces its own outcome. Summaries without a `runId` (stored before this change) keep `<assignmentId>:<kind>`, and old entries still load.
- **`useRegenerate`** (`lib/use-regenerate.ts`) replaces `useResubmit`. It calls the endpoint, then `restartAssignment`, then by default `router.push("/assignments/<id>/status")`. On an error it shows a toast (`describeApiError`) and stays put. `pendingId` drives the spinner. `submissionFromSummary` was removed, as nothing else used it.
- **Where it is used:**
  - **Paper page, Regenerate** (still `btn-ghost`, with the spinner while in flight): shown whenever the paper loaded, including the "can't show" state and papers this browser has no brief for.
  - **Progress page, Try again:** the same call with `navigate: false`, so it stays on the page and the skeleton and stages come back at once. Try again now shows even without a stored brief. The second button is Edit brief, or "Start a new paper" (`btn-ghost`) when there is no brief.
  - **Failed list row, Try again:** the same call, then the paper's progress page.
  - Papers with an attached file or a past due date regenerate directly. The "open the brief form instead" fallback is gone from these actions.
  - Edit brief and Duplicate are unchanged: they open the form and make a new paper.
- **Redirect guard** (`RunView`): `redirectedFor` is cleared when the watched paper is back to queued, writing or failed. A second completion of the same id redirects again, even on a page that never unmounted.
- **Difficulty icons:**
  - `DifficultyTag` leads with lucide `SignalLow` (Easy), `SignalMedium` (Moderate) or `SignalHigh` (Hard) at `h-3.5 w-3.5`, stroke 2.5, `aria-hidden`, in the badge's colour (`currentColor`).
  - The label text is unchanged. The badge is `inline-flex` and stays `whitespace-nowrap`.
- **PDF meter** (`lib/paper-pdf.tsx`):
  - Three `View` bars (4, 6 and 8 pt high, 2.2 pt wide) sit before the label.
  - `DIFFICULTY_BARS` fills 1, 2 or 3 of them in `DIFFICULTY_COLORS`, and the rest are `METER_EMPTY_COLOR` (`#D9D6E6`).
  - The side column (100 pt, was 90) is now a row (meter, label, marks) on the question's first line.
- **Mock teacher** (step 5):
  - `lib/current-user.ts` exports `CURRENT_USER = { name: "John Doe", initials: "JD" }`. There is no auth, nothing is sent with requests, and there is no per-user data.
  - `TopBar` shows a round `bg-violet-soft` avatar with the initials right of the bell, and the name from `sm` up. Both are in an element with `role="img"` and `aria-label="Signed in as John Doe"`. There is no menu.
  - **Layout change to fit 360 px.** The bar already used all 336 px of its row, and the avatar needed about 44 more, which wrapped "New paper" onto two lines. Below `sm`:
    - the link reads "New" ("paper" is `sr-only`, so the link's name is still "New paper")
    - nav links don't wrap
    - the avatar is `h-8` and the gap is `gap-1.5`

## Tests (backend 69, was 57; frontend 187, was 171)

- **Backend:**
  - `app.integration.test.ts`:
    - `referenceText` is stored at creation, not selected by default, and absent from `/output`
    - regenerate on a completed paper: 202, a new `jobId` and `pending` on the assignment, a new JobState, queued with `referenceText` as `extractedText`, the old paper kept, the old JobState untouched, `/status` following the new job
    - a failed paper regenerates (no reference text gives `""`)
    - 409 while pending and while processing (nothing queued, no new JobState)
    - 404 for unknown and malformed ids
    - a queue failure marks the paper and the new JobState failed
  - `generatePaperJob.test.ts`, stale jobs:
    - replaced before it starts: no model call, nothing published, logged
    - replaced mid-run, then succeeds: the assignment keeps the newer run, only the earlier stages were published (no 80, no completed), its own JobState is completed
    - final failure: nothing written or published, its JobState is failed
    - a retry: no progress published
  - The 69th backend test is from your separate commit `2c831d4` (see below).
- **Frontend:**
  - `assessment-store.test.ts`:
    - `restartAssignment` resets a completed paper and the watched `current`, and a failed unwatched one
    - it ignores unknown ids
    - a late `/status` can't undo the new run once it completes
    - a second completion makes a second notification (`a1:run-2:completed`, `a1:run-1:completed`), and a run is still announced once
    - old-format notifications load, and summaries without a run id keep the old ids
  - `PaperView.test.tsx`:
    - Regenerate calls `regenerateAssignment`, not `createAssignment`, even with a file and the brief stored; it shows the spinner while in flight, restarts the store entry (keeping `durationMinutes`) and pushes to `/assignments/a1/status`
    - 409 and network-error toasts, staying put
    - it is shown without a stored brief, and leaves the list empty
    - the difficulty icons are `lucide-signal-low/medium/high`, `aria-hidden`, and the labels are unchanged
  - `RunView.test.tsx`:
    - Try again calls the endpoint for the same id and stays, with the queue and skeleton back
    - a file brief no longer opens the form
    - Try again without a brief, with "Start a new paper"
    - the redirect fires again after a regenerated run completes on the same mounted page (this test fails without the guard reset)
    - a fresh mount after a regenerate shows the skeleton, then redirects, with an `a1:job-2:completed` notification
  - `PapersView.test.tsx`: a failed row's Try again calls the endpoint for that id, pushes to its progress page, and the row turns into Progress.
  - `paper-pdf.test.ts`: the stand-in `View` keeps its style. Meters have 1, 2 and 3 filled bars in the right colours, rising in height. Labels and marks stay text, and there is no meter without a difficulty.
  - `TopBar.test.tsx` (new):
    - "Signed in as John Doe" with "JD" and the name (hidden below `sm`), next to the bell, with no button or link inside
    - the New paper link keeps its name
  - `assignment-form.helpers.test.ts`: the `submissionFromSummary` test was removed with the helper.

## Verification

- `npm run typecheck`, `npm run lint`, `npm test` (backend 69, frontend 187) and `npm run build` pass from the root.
- **Isolated stack** (torn down by explicit PID afterwards; the `prashna-e2e` database was dropped and the Redis container stopped):
  - Redis in docker on :6380, and the API and worker on :4100 with `GENERATION_RETRY_DELAY_MS=2000`.
  - The worker had a scratchpad `fetch` preload standing in for OpenRouter. It returned a fake paper after 7 s, numbered "Version N" so each run was distinguishable, or refused the connection while a flag file existed.
  - A production build ran on :3100. The paper was created with an attached `.txt`, and its stored summary had a past due date.
  - Results in headless Chrome:
    - Badges: Easy, Moderate and Hard had `lucide-signal-low/medium/high`, `aria-hidden`, and icon colour equal to the label colour (rgb(28,107,69), rgb(132,84,0), rgb(168,22,27)).
    - Download PDF gave `electricity-and-circuits.pdf`. Rendered, it shows the meters (1, 2 and 3 bars) before the labels.
    - **Regenerate** (file and past due date) went straight to `/status`, not the form. It showed the skeleton and stages again, then landed on the next version at the same URL.
    - The list still had one paper, and the bell had two "is ready" entries with run-specific ids.
    - **409:** `POST /regenerate` during the run gave 409 `{"error":"This paper is still being written"}`.
    - **Try again (progress page):** with the flag set, Regenerate ended on "Writing stopped" after 3 attempts. Try again stayed on `/status` with the skeleton and landed on the next version.
    - **Try again (failed list row):** after a UI regenerate failed, the row's Try again went to `/status` and then the new version.
    - **Phone, 360 px:** the badges were one line of text with the icon inside, and the marks sat exactly at the right edge (gap 0). There was no horizontal overflow on the paper, progress or list pages, and a regenerate from the phone also landed on the next version.
    - **Top bar:** at 1440 px it shows "JD John Doe" right of the bell. At 360 px it shows "JD" with "Papers · New", ending at 348 px with no row overflow.
    - No console errors.
- `.next` was rebuilt afterwards with the default env. Your `next dev` (:3000), API (:4000) and worker kept running; both `tsx watch` processes had restarted on the new code.
- **Not done: the one real-model regenerate on your stack.** The plan was to regenerate your latest completed paper, "Light and reflection" (`6b0b263a395847af304b6d27`, 100 of 100 free requests left), through :3000. Claude Code's auto-mode permission check blocked it, because it replaces that paper's stored questions. The new code was confirmed live on :4000 (`POST /api/assignments/not-an-id/regenerate` gives the JSON 404), but no real paper was regenerated.

## Commits (on `main`, not pushed)

- `175973f` Keep an upload's extracted text on the assignment
- `438a362` Regenerate a paper in place with its own endpoint
- `49a16d0` Keep a replaced job from writing over its regenerated paper
- `d030c1a` Restart a regenerated paper in the store, with a notification per run
- `f97b03e` Regenerate and Try again write the same paper again
- `e5e9e7a` Give each difficulty badge a signal-bars icon
- `e15268f` Draw a difficulty meter before each level in the PDF
- `4189767` Show a mock signed-in teacher in the top bar

Made separately during this task (yours, not part of the list above): `2c831d4` Tell the model the paper's topic, and `2a498c3` Note in the Task 7 spec that the prompt now has the topic.

## Known Issues / Next Steps

- **The real-model regenerate check is still to do** (see Verification). It needs your go-ahead, since it overwrites a stored paper.
- A regenerate keeps the original "Brief received" time on the progress page (`createdAt`), because it is the same paper. "In the queue" and the later steps show the new run's times.
- Regenerating from another browser or with `curl` isn't seen by this browser's list until that paper is opened. The list only follows papers it knows are in flight, and there is still no list endpoint.
- The previous version of a regenerated paper is not kept (out of scope).
- On phones the top bar's "New paper" link reads "New" so the avatar fits. Its accessible name is unchanged.
- Still out of scope: real authentication and per-user data, LLM schema enforcement and model fallbacks, backend list and delete endpoints, an upload size limit, a duration field in the brief, Devanagari in PDFs, and a print stylesheet.
