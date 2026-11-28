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

  it("keeps the questions on the paper's topic", () => {
    const prompt = buildGenerationPrompt({ ...assignment, title: "Light and reflection", subject: "Science" } as Assignment, "");

    expect(prompt).toContain("Title: Light and reflection");
    expect(prompt).toContain("Every question must be about the title's topic, within the subject, and suited to the class.");
  });

  it("asks for an answer on every question", () => {
    const prompt = buildGenerationPrompt(assignment, "");

    expect(prompt).toContain("prompt, type, marks, difficulty, and answer");
    expect(prompt).toMatch(/multiple choice, the correct option's letter and text/);
    expect(prompt).toMatch(/numericals, the final value with its working/);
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

  it("puts a placeholder answer on every fallback question", () => {
    const paper = createFallbackPaper({
      ...assignment,
      questionTypes: [
        { type: "Multiple Choice Questions", count: 3, marksPer: 1 },
        { type: "Numerical Problems", count: 2, marksPer: 4 }
      ]
    } as Assignment);
    const questions = paper.sections.flatMap((section) => section.questions);

    expect(questions).toHaveLength(5);
    questions.forEach((question) => expect(question.answer).toMatch(/\S/));
  });
});
