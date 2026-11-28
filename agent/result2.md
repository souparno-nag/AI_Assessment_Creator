# Task2 Result

## Current Project State

- Added `backend/src/models/Assignment.ts`.
- Added `backend/src/models/JobState.ts`.
- `Assignment` now stores teacher assignment details, uploaded file path, generation status, BullMQ job id, generated paper JSON, and timestamps.
- `JobState` now stores job progress by `jobId`, linked `assignmentId`, status, progress percentage, message, error, and timestamps.

## Verification

- Passed: `npm run typecheck` in `backend`.
