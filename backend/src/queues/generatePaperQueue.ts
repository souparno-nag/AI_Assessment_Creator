import { Queue, type JobsOptions } from "bullmq";
import { env } from "../env.js";
import { redisConnectionOptions } from "../redis.js";

export const generatePaperQueueName = "generatePaper";

export type GeneratePaperJobData = {
  assignmentId: string;
  extractedText: string;
};

export type PaperQueue = {
  add(
    name: string,
    data: GeneratePaperJobData,
    options?: JobsOptions
  ): Promise<{ id?: string | number }>;
};

/**
 * Rate limits (429) and provider hiccups are usually short, so each paper gets a few tries,
 * waiting 15 s, then 30 s, ... between them. Errors that can't recover skip the retries
 * (see `UnrecoverableError` in paperGeneration.ts).
 */
export const generatePaperJobOptions: JobsOptions = {
  attempts: env.generation.attempts,
  backoff: { type: "exponential", delay: env.generation.retryDelayMs }
};

export function createGeneratePaperQueue() {
  return new Queue<GeneratePaperJobData>(generatePaperQueueName, {
    connection: redisConnectionOptions,
    defaultJobOptions: generatePaperJobOptions
  });
}
