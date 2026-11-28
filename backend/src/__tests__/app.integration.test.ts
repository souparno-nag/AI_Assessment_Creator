import { unlink } from "node:fs/promises";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { AssignmentModel } from "../models/Assignment.js";
import { JobStateModel } from "../models/JobState.js";
import type { PaperQueue } from "../queues/generatePaperQueue.js";

let mongo: MongoMemoryServer;

const queue = {
  add: vi.fn<PaperQueue["add"]>(async (_name, _data, options) => ({
    id: options?.jobId
  }))
};

const validForm = {
  subject: "Science",
  class: "7",
  dueDate: "2026-06-20",
  questionTypes: JSON.stringify([{ type: "MCQ", count: 3, marksPer: 1 }]),
  additionalInstructions: "Cover chapter 1"
};

function postAssignment() {
  const req = request(createApp({ queue })).post("/api/assignments");
  for (const [field, value] of Object.entries(validForm)) {
    req.field(field, value);
  }
  return req;
}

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

describe("POST /api/assignments", () => {
  it("creates an assignment, stores job state, then queues generation", async () => {
    let jobStateAtEnqueue: unknown;
    queue.add.mockImplementationOnce(async (_name, _data, options) => {
      jobStateAtEnqueue = (await JobStateModel.findOne({ jobId: options?.jobId }))?.toObject();
      return { id: options?.jobId };
    });

    const response = await postAssignment().expect(201);
    const { assignmentId, jobId } = response.body;

    expect(assignmentId).toBeTruthy();
    expect(jobId).toMatch(/^[0-9a-f-]{36}$/);
    expect(queue.add).toHaveBeenCalledWith(
      "generatePaper",
      { assignmentId, extractedText: "" },
      { jobId }
    );
    // JobState must exist before the worker can pick the job up.
    expect(jobStateAtEnqueue).toMatchObject({ status: "pending", progress: 0 });

    const assignment = (await AssignmentModel.findById(assignmentId))?.toObject();
    expect(assignment).toMatchObject({ status: "pending", jobId });
  });

  it("passes text extracted from an uploaded .txt file to the job", async () => {
    const response = await postAssignment()
      .attach("file", Buffer.from("Chapter 1: Cells and tissues\n"), {
        filename: "notes.txt",
        contentType: "text/plain"
      })
      .expect(201);

    expect(queue.add).toHaveBeenCalledWith(
      "generatePaper",
      expect.objectContaining({ extractedText: "Chapter 1: Cells and tissues" }),
      expect.any(Object)
    );

    const assignment = (await AssignmentModel.findById(response.body.assignmentId))?.toObject();
    expect(assignment?.uploadedFileUrl).toBeTruthy();
    await unlink(assignment!.uploadedFileUrl!);
  });

  it("stores the upload's text as reference text, and never returns it from /output", async () => {
    const response = await postAssignment()
      .attach("file", Buffer.from("Chapter 1: Cells and tissues\n"), {
        filename: "notes.txt",
        contentType: "text/plain"
      })
      .expect(201);
    const { assignmentId } = response.body;

    const stored = (await AssignmentModel.findById(assignmentId).select("+referenceText"))?.toObject();
    expect(stored?.referenceText).toBe("Chapter 1: Cells and tissues");
    // Not selected by default, so nothing reads it by accident.
    expect((await AssignmentModel.findById(assignmentId))?.toObject()).not.toHaveProperty("referenceText");

    const output = await request(createApp({ queue })).get(`/api/assignments/${assignmentId}/output`).expect(200);
    expect(JSON.stringify(output.body)).not.toContain("Cells and tissues");
    await unlink(stored!.uploadedFileUrl!);
  });

  it("rejects invalid payloads with 400 and creates nothing", async () => {
    const response = await request(createApp({ queue }))
      .post("/api/assignments")
      .field("subject", "")
      .field("class", "7")
      .field("dueDate", "2026-06-20")
      .field("questionTypes", JSON.stringify([{ type: "MCQ", count: -1, marksPer: 1 }]))
      .expect(400);

    expect(response.body.error).toBe("Invalid assignment payload");
    expect(queue.add).not.toHaveBeenCalled();
    expect(await AssignmentModel.countDocuments()).toBe(0);
  });

  it("marks the assignment and job state failed when queueing fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    queue.add.mockRejectedValueOnce(new Error("Redis unavailable"));

    await postAssignment().expect(500);

    const assignment = (await AssignmentModel.findOne())?.toObject();
    const jobState = (await JobStateModel.findOne({ jobId: assignment?.jobId }))?.toObject();
    expect(assignment?.status).toBe("failed");
    expect(jobState).toMatchObject({ status: "failed", error: "Redis unavailable" });
    errorSpy.mockRestore();
  });
});

describe("GET /api/assignments/:id", () => {
  it("returns status and generated output", async () => {
    const assignment = await AssignmentModel.create({
      title: "History Test",
      subject: "History",
      class: "9",
      dueDate: new Date("2026-06-20"),
      questionTypes: [{ type: "Essay", count: 1, marksPer: 10 }],
      status: "completed",
      jobId: "job-2",
      generatedPaper: { sections: [{ title: "A", questions: [] }] }
    });
    await JobStateModel.create({
      jobId: "job-2",
      assignmentId: assignment._id,
      status: "completed",
      progress: 100,
      message: "Done"
    });

    const status = await request(createApp({ queue }))
      .get(`/api/assignments/${assignment.id}/status`)
      .expect(200);
    const output = await request(createApp({ queue }))
      .get(`/api/assignments/${assignment.id}/output`)
      .expect(200);

    expect(status.body).toMatchObject({ status: "completed", progress: 100 });
    expect(output.body.generatedPaper.sections[0].title).toBe("A");
  });

  it.each(["status", "output"])(
    "returns 404 from /%s for malformed and unknown ids",
    async (endpoint) => {
      const app = createApp({ queue });
      const unknownId = new mongoose.Types.ObjectId().toString();

      await request(app).get(`/api/assignments/not-an-id/${endpoint}`).expect(404);
      await request(app).get(`/api/assignments/${unknownId}/${endpoint}`).expect(404);
    }
  );
});

describe("POST /api/assignments/:id/regenerate", () => {
  const oldPaper = { sections: [{ title: "Section A", questions: [{ prompt: "Old question" }] }] };

  async function createFinished(status: "completed" | "failed" | "pending" | "processing", referenceText = "") {
    const assignment = await AssignmentModel.create({
      title: "Cells",
      subject: "Science",
      class: "7",
      dueDate: new Date("2020-01-01"),
      questionTypes: [{ type: "MCQ", count: 3, marksPer: 1 }],
      status,
      jobId: "job-old",
      referenceText,
      generatedPaper: status === "completed" ? oldPaper : {}
    });
    await JobStateModel.create({
      jobId: "job-old",
      assignmentId: assignment._id,
      status,
      progress: status === "completed" || status === "failed" ? 100 : 25,
      message: "Old run"
    });
    return assignment;
  }

  const regenerate = (id: string) => request(createApp({ queue })).post(`/api/assignments/${id}/regenerate`);

  it("starts a new job on a completed paper, with its reference text, and keeps the old paper", async () => {
    const assignment = await createFinished("completed", "Chapter 1: Cells and tissues");

    const response = await regenerate(assignment.id).expect(202);
    const { assignmentId, jobId } = response.body;

    expect(assignmentId).toBe(assignment.id);
    expect(jobId).toMatch(/^[0-9a-f-]{36}$/);
    expect(jobId).not.toBe("job-old");

    const stored = (await AssignmentModel.findById(assignment.id))?.toObject();
    expect(stored).toMatchObject({ status: "pending", jobId });
    expect(stored?.generatedPaper).toMatchObject(oldPaper);

    expect((await JobStateModel.findOne({ jobId }))?.toObject()).toMatchObject({
      status: "pending",
      progress: 0,
      message: "Generation job queued"
    });
    // The old run's state is left as it was.
    expect((await JobStateModel.findOne({ jobId: "job-old" }))?.status).toBe("completed");

    expect(queue.add).toHaveBeenCalledWith(
      "generatePaper",
      { assignmentId: assignment.id, extractedText: "Chapter 1: Cells and tissues" },
      { jobId }
    );

    // /status follows the new job straight away.
    const status = await request(createApp({ queue })).get(`/api/assignments/${assignment.id}/status`).expect(200);
    expect(status.body).toMatchObject({ status: "pending", progress: 0, message: "Generation job queued" });
  });

  it("regenerates a failed paper, without reference text when it has none", async () => {
    const assignment = await createFinished("failed");

    const { body } = await regenerate(assignment.id).expect(202);

    expect((await AssignmentModel.findById(assignment.id))?.toObject()).toMatchObject({
      status: "pending",
      jobId: body.jobId
    });
    expect(queue.add).toHaveBeenCalledWith(
      "generatePaper",
      { assignmentId: assignment.id, extractedText: "" },
      { jobId: body.jobId }
    );
  });

  it.each(["pending", "processing"] as const)("refuses with 409 while the paper is %s", async (status) => {
    const assignment = await createFinished(status);

    const response = await regenerate(assignment.id).expect(409);

    expect(response.body).toEqual({ error: "This paper is still being written" });
    expect(queue.add).not.toHaveBeenCalled();
    expect((await AssignmentModel.findById(assignment.id))?.jobId).toBe("job-old");
    expect(await JobStateModel.countDocuments()).toBe(1);
  });

  it("returns 404 for unknown and malformed ids", async () => {
    await regenerate(new mongoose.Types.ObjectId().toString()).expect(404);
    await regenerate("not-an-id").expect(404);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it("marks the paper and its new job state failed when queueing fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    queue.add.mockRejectedValueOnce(new Error("Redis unavailable"));
    const assignment = await createFinished("completed");

    await regenerate(assignment.id).expect(500);

    const stored = (await AssignmentModel.findById(assignment.id))?.toObject();
    expect(stored?.status).toBe("failed");
    expect(stored?.jobId).not.toBe("job-old");
    expect((await JobStateModel.findOne({ jobId: stored?.jobId }))?.toObject()).toMatchObject({
      status: "failed",
      error: "Redis unavailable"
    });
    errorSpy.mockRestore();
  });
});
