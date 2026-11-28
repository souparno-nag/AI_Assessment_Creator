# AI Assessment Creator

## Overview

The system should allow a teacher to:

- Create an assignment
- Generate a question paper using AI
- View the generated output

## High Level Architecture

> frontend/ (Next.js + TypeScript + Zustand + TailwindCSS)
> backend/  (Node.js + Express + TypeScript + MongoDB + Redis + BullMQ + WebSocket)

- **Frontend**:

  - Assignment creation form (file upload, due date, question types, marks, instructions)
  - Real‑time job status via WebSocket
  - Output page: structured question paper with student info, sections, difficulty badges, PDF download, regenerate button
- **Backend**:

  - REST API (`POST /assignments`, `GET /assignments/:id/status`, `GET /assignments/:id/output`)
  - BullMQ queue (`generatePaper`)
  - Worker: calls LLM (OpenAI / Anthropic / local) with structured prompt → parses JSON → saves to MongoDB
  - Redis: job state caching, queue management
  - WebSocket server ([Socket.io](https://socket.io/)) – pushes status updates to frontend
- **AI Generation**:

  - Prompt engineering: input (subject, class, question types, marks, additional instructions, uploaded file text) → output **strict JSON** (sections, questions, difficulty, marks)
  - Fallback parsing (if LLM returns malformed JSON, try to repair / retry)
- **PDF Download** (bonus):

  - Use `@react-pdf/renderer` on the frontend to generate a PDF from the same structured data – ensures perfect layout, not raw HTML print.
  