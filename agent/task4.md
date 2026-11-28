# Task 4

## What already exists (work already done)

### Task 1

1. Two folders: "frontend" and "backend".
2. Inside frontend, NextJS (16, App Router, React 18) is initialized with TypeScript, TailwindCSS, Zustand, socket.io-client, react-hook-form, zod (v3), @hookform/resolvers, @react-pdf/renderer.
3. backend is initialized with Node.js + Express with TypeScript, mongoose, bullmq, ioredis, socket.io, multer, pdf-parse and @openrouter/ai-sdk-provider.
4. docker-compose.yml with MongoDB, Redis, and a RedisInsight container.
5. .env.example file for both frontend/backend.
6. Root `package.json` with scripts that run each package (`dev:backend`, `dev:worker`, `dev:frontend`, `typecheck`, `test`, `build`, `infra:up`).

### Task 2

- `backend/src/models/Assignment.ts`: teacher assignment details, uploaded file path, generation status, job id, generated paper JSON, timestamps.
- `backend/src/models/JobState.ts`: job progress by `jobId`, linked `assignmentId`, status, progress, message, error, timestamps.

### Task 3

Backend API, queue, worker and WebSocket are complete and tested (see `agent/result3.md`). The contract the frontend must use:

- `POST /api/assignments`, multipart form data:
  - `subject` (string, required), `class` (string, required), `dueDate` (`YYYY-MM-DD`, required)
  - `questionTypes`: JSON **string** of `[{ "type": string, "count": number, "marksPer": number }]` (at least one)
  - `additionalInstructions` (string, optional), `title` (string, optional; defaults to `"<subject> <class> Assignment"`)
  - `file` (optional, single file): text is extracted from `.pdf`, `.txt` and `.md` only
  - `201 { assignmentId, jobId }`, `400 { error: "Invalid assignment payload", issues }`, `500 { error }`
- `GET /api/assignments/:id/status` → `{ assignmentId, status: "pending" | "processing" | "completed" | "failed", progress, message, error }` (`404` for unknown or malformed ids)
- `GET /api/assignments/:id/output` → `{ assignmentId, status, generatedPaper }`
- Socket.io (same origin as the API):
  - emit `joinAssignment(assignmentId, ack)`; the ack fires once the socket is in room `assignment:<id>`
  - listen for `jobCompleted { assignmentId, output }` and `jobFailed { assignmentId, error }`
  - a fast job can finish before the client joins, so always fetch `/status` once after the join ack
- Backend CORS allows `FRONTEND_URL` (default `http://localhost:3000`).

### Current frontend state

- `src/app/page.tsx`: placeholder page.
- `src/store/assessment-store.ts`: placeholder store (`currentAssignmentId`, `status`).
- `src/lib/socket.ts`: shared socket.io client (`autoConnect: false`, websocket transport, `NEXT_PUBLIC_SOCKET_URL`).
- `.env.example`: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL` (both `http://localhost:4000`).

## Design Reference

Figma exports are in `agent/VedaAI - Hiring Assignment/`. Match them closely (layout, spacing, rounded cards, pill inputs, dark pill buttons, grey `#f0f0f0`-style canvas, orange accent badges).

- `Upload Material - Selector.png`: **Create Assignment** page (primary reference for this task).
- `Screenshot from 2026-05-24 19-21-06.png`: same page, desktop + mobile side by side.
- `0 State screen.png`, `Screenshot ... 19-16-00.png`: app shell + Assignments **empty state** (desktop + mobile).
- `Filled State .png`, `Screenshot ... 19-20-21.png`: Assignments **list** (cards with title, "Assigned on", "Due").
- `Assignment Ouput.png`, `Frame 1618872449.png`, `Screenshot ... 19-21-30.png`: output page (Task 5, reference only).
- `Component 1*.png`: VedaAI "V" logo marks.

## Steps

1. Setup
   - Install `react-dropzone` and `lucide-react` (icons: upload, calendar, x, plus, minus, chevron, arrows, bell).
   - Copy `.env.example` to `.env.local` (gitignored).
   - Add design tokens (colours, radii, shadows, font) to `tailwind.config.ts` and `globals.css`. Use a clean geometric sans font via `next/font` (e.g. Inter or Bricolage Grotesque).

2. App shell, `src/components/layout/`
   - Desktop (`lg` and up): left sidebar card with the VedaAI logo, "Create Assignment" pill button (dark with orange ring), nav (Home, My Groups, Assignments, AI Teacher's Toolkit, My Library), Settings, and a school card at the bottom (static "Delhi Public School, Bokaro Steel City"). The top bar has a back arrow, breadcrumb title, bell with a dot, and a "John Doe" avatar menu (static).
   - Mobile: top bar (logo, bell, avatar, menu) and a fixed bottom nav (Home, Assignments, Library, AI Toolkit), as in the mobile frames.
   - Only Assignments and Create Assignment need to work; the other nav items are visual.

3. API client, `src/lib/api.ts`
   - `createAssignment(formData)`, `getAssignmentStatus(id)`, `getAssignmentOutput(id)` using `NEXT_PUBLIC_API_URL`.
   - Typed responses. Throw a typed `ApiError` carrying `status`, `message` and Zod `issues` (for 400s).

4. Zustand store, `src/store/assessment-store.ts` (replace the placeholder)
   - `assignments`: list of `{ id, title, subject, class, dueDate, createdAt, status }`. Add on successful create and update from socket events. Persist **only** this list to localStorage with `persist` (the backend has no list endpoint yet).
   - `current`: `{ assignmentId, status, progress, message, error }` for the assignment being watched.
   - `socket`: `{ connected: boolean }`.
   - Actions: `addAssignment`, `setCurrentStatus`, `connectSocket()`, `watchAssignment(id)` (connect if needed, emit `joinAssignment` with ack, then fetch `/status` once), `unwatchAssignment()`, `disconnectSocket()`.
   - Register the `connect`, `disconnect`, `jobCompleted` and `jobFailed` handlers once. Handlers update both `current` (when the ids match) and the matching entry in `assignments`.

5. `src/components/AssignmentForm.tsx`, using react-hook-form + zod (`zodResolver`)
   - Put the schema and helpers in `src/lib/assignment-form.ts` so they can be unit tested.
   - Layout follows `Upload Material - Selector.png`: page title "Create Assignment" / "Set up a new assignment for your students", a two-segment progress bar (segment 1 = details, segment 2 = generation), and a card titled "Assignment Details" / "Basic information about your assignment".
   - Fields, in order:
     - Subject (text) and Class (text), side by side on desktop and stacked on mobile; both required, trimmed, max 100 chars.
     - File upload (react-dropzone): dashed drop zone with upload icon, "Choose a file or drag & drop it here", "PDF or TXT, up to 10MB", and a "Browse Files" button. Single file. Accept `.pdf`, `.txt`, `.md` (the backend cannot read images, so do not advertise JPEG/PNG). Reject files over 10MB or of the wrong type with an inline error. Preview: a file card with icon, name and size, plus a remove button; for text files also show the first 3 lines.
     - Due Date: native date input with a calendar icon. Required, and today or later.
     - Question Type: dynamic rows (`useFieldArray`).
       - Each row has a type dropdown ("Multiple Choice Questions", "Short Questions", "Diagram/Graph-Based Questions", "Numerical Problems"; the label is sent as `type`), a remove (×) button, a "No. of Questions" stepper (− value +) and a "Marks" stepper (marks per question).
       - Steppers clamp: questions 1–50, marks 1–20. Typing is allowed; the input is validated as an integer.
       - "Add Question Type" (dark circular + button) adds a row with the first unused type. Disable it when all four types are used. A type cannot appear twice.
       - At least one row. Disable remove on the last remaining row.
       - Running totals, right-aligned: "Total Questions: N" and "Total Marks: M" (sum of `count × marksPer`), updating live.
       - Mobile: each row becomes a card with the dropdown and × on top and the two steppers below (see the mobile frame).
     - Additional Information (For better output): dashed textarea with the placeholder "e.g Generate a question paper for 3 hour exam duration...", optional, max 1000 chars. The mic icon is decorative.
   - Footer: "← Previous" (white pill, goes back to `/assignments`) and "Next →" (dark pill, submits).
   - Submit:
     - Build `FormData` (`questionTypes` as a JSON string, `dueDate` as `YYYY-MM-DD`, `file` only if present) and call `createAssignment`.
     - While submitting, disable the form and show a spinner on "Next". Prevent double submits.
     - On success: `addAssignment(...)` then `router.push(/assignments/<assignmentId>/status)`.
     - On a 400, map server issues onto fields where possible, otherwise show a form-level error. On network or 500 errors, show a form-level error and keep the user's input.
   - Show validation messages inline under each field, in red, without layout jumps.

6. Pages (App Router)
   - `/`: redirect to `/assignments`.
   - `/assignments`:
     - Empty list: show the empty state from `0 State screen.png` (illustration, "No assignments yet", copy, "+ Create Your First Assignment" button). Build the illustration from simple SVG/CSS; it does not need to be pixel-perfect.
     - Otherwise: a grid of cards from the store (title, "Assigned on" = createdAt, "Due" = dueDate, `DD-MM-YYYY`), two columns on desktop and one on mobile, each linking to its status page, plus a floating "+ Create Assignment" button.
     - Filter, search and the card "⋮" menu are visual only.
   - `/assignments/new`: renders `AssignmentForm`.
   - `/assignments/[id]/status`:
     - On mount, `watchAssignment(id)`; on unmount, `unwatchAssignment()`.
     - Show progress segment 2 active, the assignment title, and the current state:
       - `pending`: "Queued…"
       - `processing`: animated progress bar using `progress`
       - `completed`: success, with a "View Question Paper" button linking to `/assignments/<id>` (the output page is Task 5; a placeholder page is fine)
       - `failed`: the error message, plus "Try again" (back to `/assignments/new`)
     - A `404` from `/status` shows "Assignment not found".

7. Responsiveness and accessibility
   - Must work from 360px wide to desktop with no horizontal scroll.
   - All inputs have labels, steppers have `aria-label`s, the dropzone is keyboard accessible, and focus rings are visible.

## Out of Scope (Task 5)

- Output page rendering of the generated paper, PDF download, Regenerate.
- Backend list/delete endpoints, the server-side upload size limit, and enforcing the LLM output schema.

## Notes

1. After completion, write the current state of the project in agent/result4.md.
2. Set up frontend tests with Vitest + React Testing Library (`vitest`, `jsdom`, `@vitejs/plugin-react`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`), add a `test` script, and resolve the `@/` alias. Write tests in files and run them:
   - schema: rejects empty subject/class, past due date, zero/negative/non-integer counts and marks, no question types, duplicate types; accepts a valid form
   - helpers: totals calculation, `FormData` builder (JSON `questionTypes`, date format, optional file)
   - `AssignmentForm`: add/remove rows, stepper clamping, live totals, oversize/wrong-type file rejected, loading state, successful submit calls the API and redirects (mock `next/navigation`), server 400 shown
   - store: socket handlers update `current` and `assignments` (mock `socket.io-client`); `watchAssignment` fetches `/status` after the join ack
   - status page: renders pending/processing/completed/failed and not-found states
3. `npm run typecheck`, `npm run lint`, `npm run build` and the tests must pass in `frontend/`. Then run the full stack (`npm run infra:up`, `dev:backend`, `dev:worker`, `dev:frontend` from the repo root) and create an assignment end-to-end in the browser, desktop and mobile widths.
4. Don't overthink and make no mistakes
