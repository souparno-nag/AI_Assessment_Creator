import { UnrecoverableError } from "bullmq";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generatePaperWithLlm, openRouterReason } from "../lib/paperGeneration.js";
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

describe("onAnswered", () => {
  it("runs once the model has answered, before its answer is parsed", async () => {
    respond(200, { choices: [{ message: { content: '{"sections": [oops]}' } }] });
    const onAnswered = vi.fn();

    await expect(generatePaperWithLlm(assignment, "", { onAnswered })).rejects.toThrow(/not valid JSON/);

    expect(onAnswered).toHaveBeenCalledTimes(1);
  });

  it("doesn't run when the request fails", async () => {
    respond(429);
    const onAnswered = vi.fn();

    await expect(generatePaperWithLlm(assignment, "", { onAnswered })).rejects.toThrow();

    expect(onAnswered).not.toHaveBeenCalled();
  });
});

describe("error details", () => {
  it("adds the provider's reason when OpenRouter's own message is generic", async () => {
    respond(429, {
      error: {
        code: 429,
        message: "Provider returned error",
        metadata: { raw: "google/gemma-4-31b-it:free is temporarily rate-limited upstream. Please retry shortly.", provider_name: "Google AI Studio" }
      }
    });

    await expect(generatePaperWithLlm(assignment, "")).rejects.toThrow(
      "OpenRouter request failed with 429: google/gemma-4-31b-it:free is temporarily rate-limited upstream. Please retry shortly."
    );
  });

  it("keeps OpenRouter's message when it is specific, on unrecoverable errors too", async () => {
    respond(402, { error: { code: 402, message: "Insufficient credits. Add more using https://openrouter.ai/settings/credits" } });

    const error = await generatePaperWithLlm(assignment, "").catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(UnrecoverableError);
    expect((error as Error).message).toBe(
      "OpenRouter request failed with 402: Insufficient credits. Add more using https://openrouter.ai/settings/credits"
    );
  });

  it("keeps reasons on one line and short", () => {
    expect(openRouterReason({ error: { message: "  Rate limit\n exceeded:   free-models-per-day " } })).toBe(
      "Rate limit exceeded: free-models-per-day"
    );
    expect(openRouterReason({ error: { message: "x".repeat(400) } })).toHaveLength(300);
    expect(openRouterReason(null)).toBe("");
    expect(openRouterReason({ error: { message: 42 } })).toBe("");
  });

  it("says when OpenRouter can't be reached, and retries it", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } });
    }));

    const error = await generatePaperWithLlm(assignment, "").catch((caught: unknown) => caught);

    expect((error as Error).message).toBe("Could not reach OpenRouter (ECONNREFUSED)");
    expect(error).not.toBeInstanceOf(UnrecoverableError);
  });

  it("says when the model's answer isn't valid JSON", async () => {
    respond(200, { choices: [{ message: { content: '{"sections": [oops]}' } }] });

    await expect(generatePaperWithLlm(assignment, "")).rejects.toThrow(/^The model's answer was not valid JSON \(/);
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
