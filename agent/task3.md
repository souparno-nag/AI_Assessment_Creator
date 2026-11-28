# Task 3

## What already exists (work already done)

### Task 1

1. Two folders: "frontend" and "backend".  
2. Inside frontend, NextJS is initialized with TypeScript, TailwindCSS, Zustand, socket.io-client, react-hook-form, zod, @react-pdf/renderer.
3. backend is initialized with Node.js + Express with TypeScript. Additionally, mongoose, bullmq, ioredis, socket.io, multer, pdf-parse and @openrouter/ai-sdk-provider.
4. docker-compose.yml with MongoDB, Redis, and a RedisInsight container.
5. .env.example file for both frontend/backend.

### Task 2

- Added `backend/src/models/Assignment.ts`.
- Added `backend/src/models/JobState.ts`.
- `Assignment` now stores teacher assignment details, uploaded file path, generation status, BullMQ job id, generated paper JSON, and timestamps.
- `JobState` now stores job progress by `jobId`, linked `assignmentId`, status, progress percentage, message, error, and timestamps.

## Steps

1. Implement backend/src/index.ts (Express app).  
Use cors, express.json, multer for file uploads (store in ./uploads).  
Extract text from PDF using pdf-parse.
2. Endpoint POST /api/assignments:

   - Receive form data (subject, class, dueDate, questionTypes, additionalInstructions, file)
   - Validate with Zod
   - Create an Assignment doc with status='pending'
   - Add a BullMQ job to the "generatePaper" queue with assignmentId and extracted text
   - Store jobId in the assignment
   - Return { assignmentId, jobId }
3. Endpoint GET /api/assignments/:id/status – returns status and progress (if any)
4. Endpoint GET /api/assignments/:id/output – returns the generatedPaper
5. WebSocket (Socket.io):

   - Join room `assignment:<id>`
   - On job completion, emit 'jobCompleted' with assignmentId and output
   - On error, emit 'jobFailed'
6. Create worker file backend/src/workers/generatePaperWorker.ts:
   - Connect to Redis and MongoDB
   - For each job, fetch assignment details, build a prompt (see Phase 3), call LLM, parse response, update Assignment.generatedPaper, set status='completed', push WebSocket notification.
7. Implement BullMQ queue initialization and worker in separate process (or same process in dev). Use a simple script `npm run worker`.

## Notes

1. After completion, write the current state of the project in agent/result3.md.
2. Perform unit testing (jest, vitest, @types/jest, ts-jest, vitest) for each step by writing tests (in files) and executing them.
3. Perform integration testing (supertest, mongodb-memory-server) by writing tests (in files) and executing them.
4. Test both the BullMQ (bullmq, redis-mock) and the Websocket (mock-socket).
5. Don't overthink and make no mistakes
