import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { publishJobEvent } from "../lib/notifications.js";
import { generatePaperWithLlm, type GeneratedPaper } from "../lib/paperGeneration.js";
import { AssignmentModel } from "../models/Assignment.js";
import { JobStateModel } from "../models/JobState.js";
import { UnrecoverableError } from "bullmq";
import {
  handleGeneratePaperFailure,
  processGeneratePaperJob,
  type FailedGeneratePaperJob,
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
  vi.mocked(publishJobEvent).mockResolvedValue(undefined);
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

/** The model answers (so the "checking" stage runs) and the paper parses. */
function answerWith(result: GeneratedPaper) {
  vi.mocked(generatePaperWithLlm).mockImplementation(async (_assignment, _text, hooks) => {
    await hooks?.onAnswered?.();
    return result;
  });
}

const progressEvent = (assignmentId: string, progress: number, message: string, error = "") => ({
  type: "progress",
  assignmentId,
  status: "processing",
  progress,
  message,
  error
});

/** A job as BullMQ hands it to the "failed" listener: attemptsMade includes the failed try. */
function failedJob(jobId: string, assignmentId: string, attemptsMade: number, attempts = 3, delay = 0) {
  return {
    id: jobId,
    data: { assignmentId, extractedText: "" },
    attemptsMade,
    opts: { attempts },
    delay
  } as FailedGeneratePaperJob;
}

describe("processGeneratePaperJob", () => {
  it("generates the paper, stores it, updates job state, and notifies", async () => {
    answerWith(paper);
    const assignment = await createPendingAssignment("job-1");
    const job = fakeJob("job-1", assignment.id);

    await expect(processGeneratePaperJob(job)).resolves.toEqual(paper);

    expect(generatePaperWithLlm).toHaveBeenCalledWith(
      expect.objectContaining({ subject: "Mathematics" }),
      "Chapter 1 notes",
      expect.objectContaining({ onAnswered: expect.any(Function) })
    );
    expect(vi.mocked(job.updateProgress).mock.calls.map(([progress]) => progress)).toEqual([10, 25, 80, 100]);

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

  it("publishes progress at each stage, in order, before completing", async () => {
    const assignment = await createPendingAssignment("job-7");
    const seen: Array<{ progress: number; status: string; message: string }> = [];
    vi.mocked(generatePaperWithLlm).mockImplementation(async (_assignment, _text, hooks) => {
      // What /status would say while the model writes, then once it has answered.
      seen.push((await JobStateModel.findOne({ jobId: "job-7" }))!.toObject());
      await hooks?.onAnswered?.();
      seen.push((await JobStateModel.findOne({ jobId: "job-7" }))!.toObject());
      return paper;
    });

    await processGeneratePaperJob(fakeJob("job-7", assignment.id));

    expect(vi.mocked(publishJobEvent).mock.calls.map(([event]) => event)).toEqual([
      progressEvent(assignment.id, 10, "Reading the brief"),
      progressEvent(assignment.id, 25, "Writing questions"),
      progressEvent(assignment.id, 80, "Checking the paper"),
      { type: "completed", assignmentId: assignment.id, output: paper }
    ]);
    expect(seen).toMatchObject([
      { status: "processing", progress: 25, message: "Writing questions" },
      { status: "processing", progress: 80, message: "Checking the paper" }
    ]);
  });

  it("only reports checking once the model has answered", async () => {
    vi.mocked(generatePaperWithLlm).mockRejectedValue(new Error("OpenRouter request failed with 429"));
    const assignment = await createPendingAssignment("job-8");

    await expect(processGeneratePaperJob(fakeJob("job-8", assignment.id))).rejects.toThrow();

    expect(vi.mocked(publishJobEvent).mock.calls.map(([event]) => event)).toEqual([
      progressEvent(assignment.id, 10, "Reading the brief"),
      progressEvent(assignment.id, 25, "Writing questions")
    ]);
  });

  it("keeps the last try's cause in progress during a retry, and clears it on success", async () => {
    answerWith(paper);
    const assignment = await createPendingAssignment("job-9");
    await JobStateModel.updateOne({ jobId: "job-9" }, { error: "OpenRouter request failed with 429" });

    await processGeneratePaperJob(fakeJob("job-9", assignment.id));

    expect(publishJobEvent).toHaveBeenNthCalledWith(
      1,
      progressEvent(assignment.id, 10, "Reading the brief", "OpenRouter request failed with 429")
    );
    expect((await JobStateModel.findOne({ jobId: "job-9" }))?.toObject()).toMatchObject({
      status: "completed",
      error: ""
    });
  });

  it("still completes the job when events can't be published", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(publishJobEvent).mockRejectedValue(new Error("Redis is down"));
    answerWith(paper);
    const assignment = await createPendingAssignment("job-10");

    await expect(processGeneratePaperJob(fakeJob("job-10", assignment.id))).resolves.toEqual(paper);

    expect((await AssignmentModel.findById(assignment.id))?.status).toBe("completed");
    expect((await JobStateModel.findOne({ jobId: "job-10" }))?.toObject()).toMatchObject({
      status: "completed",
      progress: 100
    });
    expect(publishJobEvent).toHaveBeenCalledTimes(4);
    expect(errorSpy).toHaveBeenCalledWith(
      `Failed to publish the progress event for assignment ${assignment.id}`,
      expect.any(Error)
    );
    expect(errorSpy).toHaveBeenCalledWith(
      `Failed to publish the completed event for assignment ${assignment.id}`,
      expect.any(Error)
    );
    errorSpy.mockRestore();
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
    expect(publishJobEvent).not.toHaveBeenCalledWith(expect.objectContaining({ type: "completed" }));
  });
});

describe("handleGeneratePaperFailure", () => {
  it("marks the assignment and job state failed and notifies after the last attempt", async () => {
    const assignment = await createPendingAssignment("job-4");

    await handleGeneratePaperFailure(
      failedJob("job-4", assignment.id, 3),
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

  it("keeps the paper writing and explains the retry before the last attempt", async () => {
    const assignment = await createPendingAssignment("job-5");
    await AssignmentModel.findByIdAndUpdate(assignment.id, { status: "processing" });

    await handleGeneratePaperFailure(
      failedJob("job-5", assignment.id, 1, 3, 15000),
      new Error("OpenRouter request failed with 429")
    );

    expect((await AssignmentModel.findById(assignment.id))?.status).toBe("processing");
    const jobState = (await JobStateModel.findOne({ jobId: "job-5" }))?.toObject();
    expect(jobState).toMatchObject({
      status: "processing",
      progress: 25,
      message: "Trying again in 15 s. Attempt 2 of 3.",
      error: "OpenRouter request failed with 429"
    });
    expect(publishJobEvent).toHaveBeenCalledTimes(1);
    expect(publishJobEvent).toHaveBeenCalledWith(
      progressEvent(
        assignment.id,
        25,
        "Trying again in 15 s. Attempt 2 of 3.",
        "OpenRouter request failed with 429"
      )
    );
  });

  it("records the final failure even when it can't be published", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(publishJobEvent).mockRejectedValue(new Error("Redis is down"));
    const assignment = await createPendingAssignment("job-11");

    await expect(
      handleGeneratePaperFailure(failedJob("job-11", assignment.id, 3), new Error("boom"))
    ).resolves.toBeUndefined();

    expect((await AssignmentModel.findById(assignment.id))?.status).toBe("failed");
    expect(errorSpy).toHaveBeenCalledWith(
      `Failed to publish the failed event for assignment ${assignment.id}`,
      expect.any(Error)
    );
    errorSpy.mockRestore();
  });

  it("fails at once on an unrecoverable error", async () => {
    const assignment = await createPendingAssignment("job-6");

    await handleGeneratePaperFailure(
      failedJob("job-6", assignment.id, 1),
      new UnrecoverableError("OpenRouter request failed with 401")
    );

    expect((await AssignmentModel.findById(assignment.id))?.status).toBe("failed");
    expect(publishJobEvent).toHaveBeenCalledWith({
      type: "failed",
      assignmentId: assignment.id,
      error: "OpenRouter request failed with 401"
    });
  });

  it("does nothing when BullMQ provides no job", async () => {
    await handleGeneratePaperFailure(undefined, new Error("lost job"));

    expect(publishJobEvent).not.toHaveBeenCalled();
  });
});

describe("stale jobs (the assignment has a newer job)", () => {
  const stalePaper = { sections: [{ title: "Old", questions: [] }] };

  it("skips a job that was replaced before it started, without calling the model", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const assignment = await createPendingAssignment("job-new");

    await expect(processGeneratePaperJob(fakeJob("job-old", assignment.id))).resolves.toBeNull();

    expect(generatePaperWithLlm).not.toHaveBeenCalled();
    expect(publishJobEvent).not.toHaveBeenCalled();
    expect((await AssignmentModel.findById(assignment.id))?.toObject()).toMatchObject({
      status: "pending",
      jobId: "job-new"
    });
    expect(warnSpy).toHaveBeenCalledWith(`Ignoring job job-old: assignment ${assignment.id} has a newer job`);
    warnSpy.mockRestore();
  });

  it("writes nothing to the assignment and publishes nothing once replaced, even on success", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const assignment = await createPendingAssignment("job-old");
    vi.mocked(generatePaperWithLlm).mockImplementation(async (_assignment, _text, hooks) => {
      // A regenerate lands while the model writes (the old run had been marked failed).
      await AssignmentModel.findByIdAndUpdate(assignment.id, {
        status: "pending",
        jobId: "job-new",
        generatedPaper: stalePaper
      });
      await hooks?.onAnswered?.();
      return paper;
    });

    await expect(processGeneratePaperJob(fakeJob("job-old", assignment.id))).resolves.toEqual(paper);

    const stored = (await AssignmentModel.findById(assignment.id))?.toObject();
    expect(stored).toMatchObject({ status: "pending", jobId: "job-new" });
    expect(stored?.generatedPaper?.sections).toEqual(stalePaper.sections);
    // Only the stages before the regenerate were announced: no "checking", no "completed".
    expect(vi.mocked(publishJobEvent).mock.calls.map(([event]) => event)).toEqual([
      progressEvent(assignment.id, 10, "Reading the brief"),
      progressEvent(assignment.id, 25, "Writing questions")
    ]);
    // Its own JobState still records how it ended.
    expect((await JobStateModel.findOne({ jobId: "job-old" }))?.status).toBe("completed");
    expect(warnSpy).toHaveBeenCalledWith(`Ignoring job job-old: assignment ${assignment.id} has a newer job`);
    warnSpy.mockRestore();
  });

  it("writes nothing to the assignment and publishes nothing on its final failure", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const assignment = await createPendingAssignment("job-new");
    await AssignmentModel.findByIdAndUpdate(assignment.id, { status: "processing" });

    await handleGeneratePaperFailure(failedJob("job-old", assignment.id, 3), new Error("boom"));

    expect((await AssignmentModel.findById(assignment.id))?.status).toBe("processing");
    expect(publishJobEvent).not.toHaveBeenCalled();
    expect((await JobStateModel.findOne({ jobId: "job-old" }))?.toObject()).toMatchObject({
      status: "failed",
      error: "boom"
    });
    expect(warnSpy).toHaveBeenCalledWith(`Ignoring job job-old: assignment ${assignment.id} has a newer job`);
    warnSpy.mockRestore();
  });

  it("publishes no retry progress for a stale job", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const assignment = await createPendingAssignment("job-new");

    await handleGeneratePaperFailure(failedJob("job-old", assignment.id, 1, 3, 15000), new Error("429"));

    expect(publishJobEvent).not.toHaveBeenCalled();
    expect((await AssignmentModel.findById(assignment.id))?.status).toBe("pending");
    warnSpy.mockRestore();
  });
});
