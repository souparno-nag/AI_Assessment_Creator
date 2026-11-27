import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { publishJobEvent } from "../lib/notifications.js";
import { generatePaperWithLlm, type GeneratedPaper } from "../lib/paperGeneration.js";
import { AssignmentModel } from "../models/Assignment.js";
import { JobStateModel } from "../models/JobState.js";
import {
  handleGeneratePaperFailure,
  processGeneratePaperJob,
  type GeneratePaperJob
} from "../workers/generatePaperJob.js";

vi.mock("../lib/paperGeneration.js", () => ({
  generatePaperWithLlm: vi.fn()
}));

vi.mock("../lib/notifications.js", () => ({
  publishJobEvent: vi.fn(async () => {})
}));

const paper: GeneratedPaper = {
  studentInfoFields: [{ label: "Name", type: "text" }],
  sections: [
    {
      title: "Section A",
      instructions: "Attempt all questions",
      questions: [
        { prompt: "What is 2 + 2?", type: "MCQ", marks: 1, difficulty: "easy" }
      ]
    }
  ]
};

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ instance: { ip: "127.0.0.1" } });
  await mongoose.connect(mongo.getUri());
});

beforeEach(async () => {
  vi.clearAllMocks();
  await AssignmentModel.deleteMany({});
  await JobStateModel.deleteMany({});
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

async function createPendingAssignment(jobId: string) {
  const assignment = await AssignmentModel.create({
    title: "Math Test",
    subject: "Mathematics",
    class: "8",
    dueDate: new Date("2026-12-15"),
    questionTypes: [{ type: "MCQ", count: 1, marksPer: 1 }],
    status: "pending",
    jobId
  });
  await JobStateModel.create({
    jobId,
    assignmentId: assignment._id,
    status: "pending",
    progress: 0
  });
  return assignment;
}

function fakeJob(jobId: string, assignmentId: string): GeneratePaperJob {
  return {
    id: jobId,
    data: { assignmentId, extractedText: "Chapter 1 notes" },
    updateProgress: vi.fn(async () => {})
  };
}

describe("processGeneratePaperJob", () => {
  it("generates the paper, stores it, updates job state, and notifies", async () => {
    vi.mocked(generatePaperWithLlm).mockResolvedValue(paper);
    const assignment = await createPendingAssignment("job-1");
    const job = fakeJob("job-1", assignment.id);

    await expect(processGeneratePaperJob(job)).resolves.toEqual(paper);

    expect(generatePaperWithLlm).toHaveBeenCalledWith(
      expect.objectContaining({ subject: "Mathematics" }),
      "Chapter 1 notes"
    );
    expect(job.updateProgress).toHaveBeenNthCalledWith(1, 25);
    expect(job.updateProgress).toHaveBeenNthCalledWith(2, 100);

    const stored = (await AssignmentModel.findById(assignment.id))?.toObject();
    expect(stored?.status).toBe("completed");
    expect(stored?.generatedPaper?.sections).toEqual(paper.sections);

    const jobState = (await JobStateModel.findOne({ jobId: "job-1" }))?.toObject();
    expect(jobState).toMatchObject({ status: "completed", progress: 100, error: "" });

    expect(publishJobEvent).toHaveBeenCalledWith({
      type: "completed",
      assignmentId: assignment.id,
      output: paper
    });
  });

  it("rejects when the assignment does not exist", async () => {
    const missingId = new mongoose.Types.ObjectId().toString();

    await expect(processGeneratePaperJob(fakeJob("job-2", missingId))).rejects.toThrow(
      `Assignment ${missingId} not found`
    );
    expect(generatePaperWithLlm).not.toHaveBeenCalled();
    expect(publishJobEvent).not.toHaveBeenCalled();
  });

  it("rejects when generation fails so BullMQ marks the job failed", async () => {
    vi.mocked(generatePaperWithLlm).mockRejectedValue(
      new Error("OpenRouter request failed with 429")
    );
    const assignment = await createPendingAssignment("job-3");

    await expect(processGeneratePaperJob(fakeJob("job-3", assignment.id))).rejects.toThrow(
      "OpenRouter request failed with 429"
    );
    expect(publishJobEvent).not.toHaveBeenCalled();
  });
});

describe("handleGeneratePaperFailure", () => {
  it("marks the assignment and job state failed and notifies", async () => {
    const assignment = await createPendingAssignment("job-4");

    await handleGeneratePaperFailure(
      fakeJob("job-4", assignment.id),
      new Error("OpenRouter request failed with 429")
    );

    const stored = (await AssignmentModel.findById(assignment.id))?.toObject();
    expect(stored?.status).toBe("failed");

    const jobState = (await JobStateModel.findOne({ jobId: "job-4" }))?.toObject();
    expect(jobState).toMatchObject({
      status: "failed",
      progress: 100,
      error: "OpenRouter request failed with 429"
    });

    expect(publishJobEvent).toHaveBeenCalledWith({
      type: "failed",
      assignmentId: assignment.id,
      error: "OpenRouter request failed with 429"
    });
  });

  it("does nothing when BullMQ provides no job", async () => {
    await handleGeneratePaperFailure(undefined, new Error("lost job"));

    expect(publishJobEvent).not.toHaveBeenCalled();
  });
});
