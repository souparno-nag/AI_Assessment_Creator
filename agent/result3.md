# Task 3 Result

## Backend API (`backend/src/app.ts`)

- Express app factory `createApp({ queue? })` with CORS, `express.json`, and Multer (uploads stored in `backend/uploads/`).
- `POST /api/assignments`
  - multipart form, validated with Zod (`lib/assignmentValidation.ts`); invalid payloads return `400` with Zod issues
  - extracts text from uploaded files (`lib/pdf.ts`): PDFs via `pdf-parse` 2.x, plus `.txt` / `.md` / `text/*` files
  - generates the BullMQ job id up front (`randomUUID()`), creates the `Assignment` (`status="pending"`, `jobId`) and its `JobState`, **then** adds the `generatePaper` job with `{ jobId }` — so a fast worker can never write JobState before the API does
  - if queueing fails, the assignment and JobState are marked `failed` and the request returns `500`
  - returns `201 { assignmentId, jobId }`
- `GET /api/assignments/:id/status` → `{ assignmentId, status, progress, message, error }`
- `GET /api/assignments/:id/output` → `{ assignmentId, status, generatedPaper }`
- Malformed or unknown ids return `404` (previously a malformed id crashed Mongoose with a 500).

## WebSocket (`backend/src/socket.ts`, `backend/src/lib/notifications.ts`)

- `createSocketServer(httpServer)` sets up Socket.io; `server.ts` wires it to the HTTP server.
- Clients emit `joinAssignment(assignmentId, ack?)` to join room `assignment:<id>`; the optional ack confirms the join.
- The worker runs in a separate process, so it publishes job events to the Redis channel `assignment-job-events`; the API subscribes and emits `jobCompleted { assignmentId, output }` or `jobFailed { assignmentId, error }` to the room.
- Malformed pub/sub messages are logged and ignored instead of crashing the API.

## Queue and Worker

- Queue: `backend/src/queues/generatePaperQueue.ts` (`generatePaper`).
- Job logic: `backend/src/workers/generatePaperJob.ts`
  - `processGeneratePaperJob` — loads the assignment, sets `processing` (25%), calls the LLM, stores `generatedPaper`, sets `completed` (100%), publishes `completed`
  - `handleGeneratePaperFailure` — sets assignment + JobState `failed` with the error, publishes `failed`
- Worker process: `backend/src/workers/generatePaperWorker.ts` (`npm run worker`) — connects MongoDB, runs the BullMQ `Worker`, and records failures (errors while recording are logged, not thrown).

## AI Generation (`backend/src/lib/paperGeneration.ts`)

- Builds the prompt, calls OpenRouter chat completions with `response_format: json_object`, extracts and parses the JSON.
- With no `OPENROUTER_API_KEY`, returns a local placeholder paper (for development only).

## Tests (`npm test` → 7 files, 28 tests, all passing)

- `assignmentValidation.test.ts` — Zod form parsing.
- `paperGeneration.test.ts` — prompt building, JSON parsing, fallback paper.
- `uploadedText.test.ts` — PDF (generated in the test), `.txt` / `.md` / `text/plain`, unsupported types.
- `queue.test.ts` — BullMQ queue initialisation.
- `generatePaperJob.test.ts` — worker success, missing assignment, LLM failure, failure handler (mongodb-memory-server, mocked LLM and notifications).
- `socket.test.ts` — real `createSocketServer` + `attachJobEventSubscriber` + `publishJobEvent` over `ioredis-mock` pub/sub: `connected`, `jobCompleted`, `jobFailed`, room isolation, malformed messages.
- `app.integration.test.ts` — supertest + mongodb-memory-server: create (JobState exists before enqueue), `.txt` upload, `400` validation, queue failure, status/output, `404`s.
- `backend/vitest.config.ts` limits tests to `src/` (compiled copies in `dist/` were being run twice).

## Verification

- `npm run typecheck`, `npm test` (3 consecutive runs) and `npm run build` pass.
- Live run against real Redis + MongoDB, built server and worker:
  - create → queue → worker → `completed`, status/output endpoints, `jobCompleted` delivered over Socket.io
  - PDF uploads extracted correctly on freshly started processes
  - real LLM run with `nvidia/nemotron-3.5-super-vl:free`: paper generated in ~12s with correct counts and marks

## Changes in this pass

- Upgraded `pdf-parse` 1.1.1 → 2.4.5 and removed `@types/pdf-parse` (v2 ships its own types). 1.1.1 bundles a 2017 pdf.js that failed with "bad XRef entry" on the first three PDFs each fresh process parsed.
- Root `package.json` with scripts that delegate to `backend/` and `frontend/` (`typecheck`, `test`, `build`, `dev:backend`, `dev:worker`, `dev:frontend`, `infra:up`, ...).

## Known Issues / Next Steps

- **LLM output structure is not enforced.** The prompt does not define the exact JSON schema, and parsing only checks that `sections` is an array. A real model returned `section.name` instead of `title`, capitalised difficulty (`"Easy"`), MCQ options embedded in the question text, and a different `studentInfoFields` shape. Needed before the frontend: an explicit schema in the prompt, Zod validation and normalisation, and one repair retry.
- No BullMQ retries/backoff: an OpenRouter `429` fails the job immediately. Free models are often rate-limited upstream (`google/gemma-4-31b-it:free` was).
- The fallback paper's student info uses "Class" instead of "Section" (the brief requires Name, Roll Number, Section).
- The docker-compose MongoDB container cannot start while a local `mongod` is using port 27017; the backend works against the local MongoDB.
- The frontend should call `/status` after joining the socket room, since a fast job can finish before the client joins.

## Running

- Infrastructure: `npm run infra:up` from the repo root (or `docker compose up -d`).
- API: `npm run dev:backend`; worker: `npm run dev:worker` (both from the repo root).
- Configure `backend/.env` from `backend/.env.example` (`OPENROUTER_API_KEY`, `OPENROUTER_MODEL`).
