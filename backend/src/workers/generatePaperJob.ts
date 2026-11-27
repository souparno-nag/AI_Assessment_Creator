import type { Job } from "bullmq";
import { publishJobEvent } from "../lib/notifications.js";
import { generatePaperWithLlm } from "../lib/paperGeneration.js";
import { AssignmentModel } from "../models/Assignment.js";
import { JobStateModel } from "../models/JobState.js";
import type { GeneratePaperJobData } from "../queues/generatePaperQueue.js";

export type GeneratePaperJob = Pick<
  Job<GeneratePaperJobData>,
  "id" | "data" | "updateProgress"
>;

export async function processGeneratePaperJob(job: GeneratePaperJob) {
  const { assignmentId, extractedText } = job.data;
  const assignment = await AssignmentModel.findById(assignmentId);

  if (!assignment) {
    throw new Error(`Assignment ${assignmentId} not found`);
  }

  assignment.status = "processing";
  await assignment.save();
  await JobStateModel.findOneAndUpdate(
    { jobId: String(job.id) },
    {
      assignmentId,
      status: "processing",
      progress: 25,
      message: "Generating question paper"
    },
    { upsert: true }
  );
  await job.updateProgress(25);

  const generatedPaper = await generatePaperWithLlm(
    assignment.toObject(),
    extractedText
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
  await publishJobEvent({
    type: "completed",
    assignmentId,
    output: generatedPaper
  });

  return generatedPaper;
}

export async function handleGeneratePaperFailure(
  job: Pick<GeneratePaperJob, "id" | "data"> | undefined,
  error: Error
) {
  const assignmentId = job?.data.assignmentId;

  if (!assignmentId) {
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
  await publishJobEvent({
    type: "failed",
    assignmentId,
    error: error.message
  });
}
