import { describe, expect, it } from "vitest";
import {
  buildGenerationPrompt,
  createFallbackPaper,
  parseGeneratedPaperResponse
} from "../lib/paperGeneration.js";
import type { Assignment } from "../models/Assignment.js";

const assignment = {
  title: "Algebra Test",
  subject: "Mathematics",
  class: "8",
  dueDate: new Date("2026-06-10"),
  questionTypes: [{ type: "Short Answer", count: 2, marksPer: 5 }],
  additionalInstructions: "Include one word problem"
} as Assignment;

describe("paper generation helpers", () => {
  it("builds prompts with assignment details and extracted text", () => {
    const prompt = buildGenerationPrompt(assignment, "Linear equations notes");

    expect(prompt).toContain("Mathematics");
    expect(prompt).toContain("Short Answer");
    expect(prompt).toContain("Linear equations notes");
  });

  it("parses JSON even when wrapped by model prose", () => {
    const parsed = parseGeneratedPaperResponse(
      'Here is the JSON: {"studentInfoFields":[],"sections":[{"title":"A","questions":[]}]}'
    );

    expect(parsed.sections).toHaveLength(1);
  });

  it("creates a local fallback paper when no LLM key is configured", () => {
    const paper = createFallbackPaper(assignment);

    expect(paper.sections[0].questions).toHaveLength(2);
    expect(paper.sections[0].questions[0].marks).toBe(5);
  });
});
