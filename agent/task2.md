# Task2

## What already exists

1. Two folders: "frontend" and "backend".  
2. Inside frontend, NextJS is initialized with TypeScript, TailwindCSS, Zustand, socket.io-client, react-hook-form, zod, @react-pdf/renderer.
3. backend is initialized with Node.js + Express with TypeScript. Additionally, mongoose, bullmq, ioredis, socket.io, multer, pdf-parse and @openrouter/ai-sdk-provider.
4. docker-compose.yml with MongoDB, Redis, and a RedisInsight container.
5. .env.example file for both frontend/backend

## Steps

1. Create backend/src/models/Assignment.ts:

    - userId (string, optional)
    - title (string)
    - subject (string)
    - class (string)
    - dueDate (Date)
    - questionTypes: array of { type: string, count: number, marksPer: number }
    - additionalInstructions (string)
    - uploadedFileUrl (string, optional) – store file path or S3 key (we'll keep it local for now)
    - status: 'pending' | 'processing' | 'completed' | 'failed'
    - jobId (string)
    - generatedPaper: { sections: [], studentInfoFields: [] } – store the parsed LLM output
    - createdAt, updatedAt

2. Also create backend/src/models/JobState.ts for caching job progress

## Notes

1. After completion, write the current state of the project in agent/result2.md.
2. Don't overthink and make no mistakes
