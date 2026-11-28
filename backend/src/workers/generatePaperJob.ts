import { UnrecoverableError, type Job } from "bullmq";
import { publishJobEvent, type JobEvent } from "../lib/notifications.js";
import { generatePaperWithLlm } from "../lib/paperGeneration.js";
import { AssignmentModel } from "../models/Assignment.js";
import { JobStateModel } from "../models/JobState.js";
import type { GeneratePaperJobData } from "../queues/generatePaperQueue.js";

export type GeneratePaperJob = Pick<
  Job<GeneratePaperJobData>,
  "id" | "data" | "updateProgress"
>;

/** The stages a paper passes through while it is being written, with their progress. */
export const GENERATION_STAGES = {
  reading: { progress: 10, message: "Reading the brief" },
  writing: { progress: 25, message: "Writing questions" },
  checking: { progress: 80, message: "Checking the paper" }
} as const;

/**
 * Live updates are best-effort: the page also polls /status, so an event that can't be
 * published is logged and must never fail the job.
 */
async function notify(event: JobEvent) {
  try {
    await publishJobEvent(event);
  } catch (error) {
    console.error(`Failed to publish the ${event.type} event for assignment ${event.assignmentId}`, error);
  }
}

async function reportStage(
  job: GeneratePaperJob,
  assignmentId: string,
  { progress, message }: { progress: number; message: string }
) {
  // The error stays as it is: during a retry it still explains why the last try failed.
  const state = await JobStateModel.findOneAndUpdate(
    { jobId: String(job.id) },
    { assignmentId, status: "processing", progress, message },
    { upsert: true, new: true }
  );
  await job.updateProgress(progress);
  await notify({
    type: "progress",
    assignmentId,
    status: "processing",
    progress,
    message,
    error: String(state?.error ?? "")
  });
}

export async function processGeneratePaperJob(job: GeneratePaperJob) {
  const { assignmentId, extractedText } = job.data;
  const assignment = await AssignmentModel.findById(assignmentId);

  if (!assignment) {
    throw new Error(`Assignment ${assignmentId} not found`);
  }

  await reportStage(job, assignmentId, GENERATION_STAGES.reading);
  assignment.status = "processing";
  await assignment.save();

  await reportStage(job, assignmentId, GENERATION_STAGES.writing);
  const generatedPaper = await generatePaperWithLlm(
    assignment.toObject(),
    extractedText,
    // The model has answered and its answer is about to be parsed.
    { onAnswered: () => reportStage(job, assignmentId, GENERATION_STAGES.checking) }
  );

  assignment.generatedPaper = generatedPaper;
  assignment.status = "completed";
  await assignment.save();
  await JobStateModel.findOneAndUpdate(
    { jobId: String(job.id) },
    {
      assignmentId,
      status: "completed",
      progress: 100,
      message: "Question paper generated",
      error: ""
    },
    { upsert: true }
  );
  await job.updateProgress(100);
  await notify({
    type: "completed",
    assignmentId,
    output: generatedPaper
  });

  return generatedPaper;
}

export type FailedGeneratePaperJob = Pick<
  Job<GeneratePaperJobData>,
  "id" | "data" | "attemptsMade" | "opts"
> & { delay?: number };

/** True when BullMQ won't run the job again (it fires "failed" for every attempt). */
export function isFinalAttempt(job: FailedGeneratePaperJob, error: Error) {
  const unrecoverable = error instanceof UnrecoverableError || error.name === "UnrecoverableError";
  // By the time "failed" fires, attemptsMade already counts the attempt that just failed.
  return unrecoverable || job.attemptsMade >= (job.opts.attempts ?? 1);
}

export async function handleGeneratePaperFailure(
  job: FailedGeneratePaperJob | undefined,
  error: Error
) {
  const assignmentId = job?.data.assignmentId;

  if (!job || !assignmentId) {
    return;
  }

  if (!isFinalAttempt(job, error)) {
    // Keep the paper "writing" while BullMQ waits to retry; the message says why.
    const attempts = job.opts.attempts ?? 1;
    const seconds = Math.round((job.delay ?? 0) / 1000);
    const retry = {
      status: "processing" as const,
      progress: GENERATION_STAGES.writing.progress,
      message: `Trying again${seconds ? ` in ${seconds} s` : " now"}. Attempt ${job.attemptsMade + 1} of ${attempts}.`,
      // The cause of the failed try; cleared when an attempt succeeds.
      error: error.message
    };
    await JobStateModel.findOneAndUpdate(
      { jobId: String(job.id ?? "") },
      { assignmentId, ...retry },
      { upsert: true }
    );
    await notify({ type: "progress", assignmentId, ...retry });
    return;
  }

  await AssignmentModel.findByIdAndUpdate(assignmentId, { status: "failed" });
  await JobStateModel.findOneAndUpdate(
    { jobId: String(job.id ?? "") },
    {
      assignmentId,
      status: "failed",
      progress: 100,
      message: "Question paper generation failed",
      error: error.message
    },
    { upsert: true }
  );
  await notify({
    type: "failed",
    assignmentId,
    error: error.message
  });
}
