import { describe, expect, it } from "vitest";
import { describeJobError } from "@/lib/job-errors";

describe("describeJobError", () => {
  it.each([
    ["OpenRouter request failed with 429", "The AI service is busy right now.", "Try again in a minute."],
    ["OpenRouter request failed with 402", "The AI service account has run out of credit.", "Whoever runs Prashna needs to add credit, then try again."],
    ["OpenRouter request failed with 401", "The AI service turned down Prashna's key.", "Whoever runs Prashna needs to check the key in its settings."],
    ["OpenRouter request failed with 404", "The AI model Prashna is set to use isn't available.", "Whoever runs Prashna needs to pick another model."],
    ["OpenRouter request failed with 503", "The AI service had a problem on its side.", "Try again in a few minutes."],
    ["fetch failed", "Prashna couldn't reach the AI service.", "Try again in a minute."],
    ["LLM response did not contain JSON", "The AI's answer wasn't a usable question paper.", "Try again. A new attempt usually works."],
    ["Generated paper is missing sections", "The AI's answer wasn't a usable question paper.", "Try again. A new attempt usually works."],
    ["Assignment 66ab not found", "The server lost this paper's brief.", "Start a new paper with the same brief."]
  ])("explains %s", (raw, reason, advice) => {
    expect(describeJobError(raw)).toEqual({ reason, advice, detail: raw });
  });

  it("falls back to a general message", () => {
    expect(describeJobError("Something odd")).toEqual({
      reason: "Something went wrong while writing the paper.",
      advice: "Try again.",
      detail: "Something odd"
    });
    expect(describeJobError(null).detail).toBe("");
  });
});
