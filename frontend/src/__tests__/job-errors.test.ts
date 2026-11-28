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
    ["Assignment 66ab not found", "The server lost this paper's brief.", "Start a new paper with the same brief."],
    // With OpenRouter's reason appended, as the worker now reports it:
    [
      "OpenRouter request failed with 429: google/gemma-4-31b-it:free is temporarily rate-limited upstream. Please retry shortly, or add your own key to accumulate your rate limits: https://openrouter.ai/settings/integrations",
      "The AI model is overloaded at its provider right now.",
      "Try again in a few minutes, or whoever runs Prashna can switch to another model."
    ],
    [
      "OpenRouter request failed with 429: Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day",
      "Today's free AI requests are used up.",
      "They reset at midnight UTC. Adding credit on OpenRouter raises the daily limit."
    ],
    ["OpenRouter request failed with 429: Rate limit exceeded: free-models-per-min.", "Too many papers were sent in the last minute.", "Try again in a minute."],
    [
      "OpenRouter request failed with 402: Insufficient credits. Add more using https://openrouter.ai/settings/credits",
      "The AI service account has run out of credit.",
      "Whoever runs Prashna needs to add credit, then try again."
    ],
    ["Could not reach OpenRouter (ECONNREFUSED)", "Prashna couldn't reach the AI service.", "Try again in a minute."],
    [
      "The model's answer was not valid JSON (Unexpected token o in JSON at position 513)",
      "The AI's answer wasn't a usable question paper.",
      "Try again. A new attempt usually works."
    ]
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
