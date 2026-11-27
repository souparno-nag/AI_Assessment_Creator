import { Queue, type JobsOptions } from "bullmq";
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

export function createGeneratePaperQueue() {
  return new Queue<GeneratePaperJobData>(generatePaperQueueName, {
    connection: redisConnectionOptions
  });
}
