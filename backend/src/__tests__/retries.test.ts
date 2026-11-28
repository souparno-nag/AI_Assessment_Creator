import { UnrecoverableError } from "bullmq";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generatePaperWithLlm } from "../lib/paperGeneration.js";
import { generatePaperJobOptions } from "../queues/generatePaperQueue.js";
import { isFinalAttempt, type FailedGeneratePaperJob } from "../workers/generatePaperJob.js";
import type { Assignment } from "../models/Assignment.js";

vi.mock("../env.js", () => ({
  env: {
    openrouter: { apiKey: "test-key", model: "test/model" },
    generation: { attempts: 3, retryDelayMs: 15000 },
    redis: { host: "localhost", port: 6379 }
  }
}));

const assignment = {
  title: "Geometry",
  subject: "Mathematics",
  class: "9",
  dueDate: new Date("2026-12-15"),
  questionTypes: [{ type: "Multiple Choice Questions", count: 2, marksPer: 1 }],
  additionalInstructions: ""
} as Assignment;

const respond = (status: number, body: unknown = {}) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }))
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("OpenRouter errors", () => {
  it.each([429, 500, 503])("treats %s as worth retrying", async (status) => {
    respond(status);

    const error = await generatePaperWithLlm(assignment, "").catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(UnrecoverableError);
    expect((error as Error).message).toBe(`OpenRouter request failed with ${status}`);
  });

  it.each([400, 401, 402, 403, 404])("fails %s at once, without retries", async (status) => {
    respond(status);

    await expect(generatePaperWithLlm(assignment, "")).rejects.toBeInstanceOf(UnrecoverableError);
  });

  it("returns the parsed paper on success", async () => {
    respond(200, { choices: [{ message: { content: '{"studentInfoFields":[],"sections":[]}' } }] });

    await expect(generatePaperWithLlm(assignment, "")).resolves.toEqual({ studentInfoFields: [], sections: [] });
  });
});

describe("retry settings", () => {
  it("gives each paper three tries with exponential backoff from 15 s", () => {
    expect(generatePaperJobOptions).toEqual({ attempts: 3, backoff: { type: "exponential", delay: 15000 } });
  });

  const job = (attemptsMade: number, attempts = 3): FailedGeneratePaperJob =>
    ({ id: "j", data: { assignmentId: "a", extractedText: "" }, attemptsMade, opts: { attempts } }) as FailedGeneratePaperJob;

  it("only treats the last attempt, or an unrecoverable error, as final", () => {
    const error = new Error("OpenRouter request failed with 429");

    expect(isFinalAttempt(job(1), error)).toBe(false);
    expect(isFinalAttempt(job(2), error)).toBe(false);
    expect(isFinalAttempt(job(3), error)).toBe(true);
    expect(isFinalAttempt(job(1), new UnrecoverableError("OpenRouter request failed with 401"))).toBe(true);
    expect(isFinalAttempt(job(1, 1), error)).toBe(true);
  });
});
