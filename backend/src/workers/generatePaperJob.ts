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

/**
 * A regenerate gives the assignment a new job. From then on an older job is stale: it may still
 * update its own JobState, but it must not touch the assignment or speak for it.
 */
async function isStaleJob(jobId: string, assignmentId: string) {
  const owner = await AssignmentModel.findById(assignmentId).select("jobId");
  return isNewerJob(owner?.jobId, jobId);
}

const isNewerJob = (assignmentJobId: unknown, jobId: string) =>
  !!assignmentJobId && String(assignmentJobId) !== jobId;

function logStaleJob(jobId: string, assignmentId: string) {
  console.warn(`Ignoring job ${jobId}: assignment ${assignmentId} has a newer job`);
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

  if (await isStaleJob(String(job.id), assignmentId)) {
    return;
  }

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
  const jobId = String(job.id);
  const assignment = await AssignmentModel.findById(assignmentId);

  if (!assignment) {
    throw new Error(`Assignment ${assignmentId} not found`);
  }

  // Replaced before it started: don't spend a model request on it.
  if (isNewerJob(assignment.jobId, jobId)) {
    logStaleJob(jobId, assignmentId);
    return null;
  }

  // Each write to the assignment is conditional on it still having this job, so a regenerate
  // that lands while this one runs can't be overwritten by it.
  const ownJob = { _id: assignment._id, jobId: assignment.jobId };

  await reportStage(job, assignmentId, GENERATION_STAGES.reading);
  await AssignmentModel.updateOne(ownJob, { status: "processing" });

  await reportStage(job, assignmentId, GENERATION_STAGES.writing);
  const generatedPaper = await generatePaperWithLlm(
    assignment.toObject(),
    extractedText,
    // The model has answered and its answer is about to be parsed.
    { onAnswered: () => reportStage(job, assignmentId, GENERATION_STAGES.checking) }
  );

  const stored = await AssignmentModel.findOneAndUpdate(ownJob, {
    generatedPaper,
    status: "completed"
  });
  await JobStateModel.findOneAndUpdate(
    { jobId },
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

  if (!stored) {
    logStaleJob(jobId, assignmentId);
    return generatedPaper;
  }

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

  const jobId = String(job.id ?? "");
  // A stale job records its own outcome in its JobState, and nothing else.
  const stale = await isStaleJob(jobId, assignmentId);

  if (stale) {
    logStaleJob(jobId, assignmentId);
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
      { jobId },
      { assignmentId, ...retry },
      { upsert: true }
    );

    if (!stale) {
      await notify({ type: "progress", assignmentId, ...retry });
    }
    return;
  }

  if (!stale) {
    await AssignmentModel.findByIdAndUpdate(assignmentId, { status: "failed" });
  }
  await JobStateModel.findOneAndUpdate(
    { jobId },
    {
      assignmentId,
      status: "failed",
      progress: 100,
      message: "Question paper generation failed",
      error: error.message
    },
    { upsert: true }
  );

  if (stale) {
    return;
  }

  await notify({
    type: "failed",
    assignmentId,
    error: error.message
  });
}
