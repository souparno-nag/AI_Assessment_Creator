import { Worker } from "bullmq";
import { connectMongo } from "../db.js";
import {
  generatePaperQueueName,
  type GeneratePaperJobData
} from "../queues/generatePaperQueue.js";
import { redisConnectionOptions } from "../redis.js";
import {
  handleGeneratePaperFailure,
  processGeneratePaperJob
} from "./generatePaperJob.js";

await connectMongo();

const worker = new Worker<GeneratePaperJobData>(
  generatePaperQueueName,
  processGeneratePaperJob,
  { connection: redisConnectionOptions }
);

worker.on("failed", (job, error) => {
  handleGeneratePaperFailure(job, error).catch((recordError: unknown) => {
    console.error("Failed to record job failure", recordError);
  });
});

console.log(`Worker listening on queue "${generatePaperQueueName}"`);
