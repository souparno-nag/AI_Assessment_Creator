import { describe, expect, it } from "vitest";
import { parseAssignmentForm } from "../lib/assignmentValidation.js";

describe("parseAssignmentForm", () => {
  it("parses multipart string fields into typed assignment input", () => {
    const parsed = parseAssignmentForm({
      subject: "Mathematics",
      class: "8",
      dueDate: "2026-06-10",
      questionTypes: JSON.stringify([
        { type: "Short Answer", count: "2", marksPer: "5" }
      ]),
      additionalInstructions: "Use easy language"
    });

    expect(parsed.questionTypes).toEqual([
      { type: "Short Answer", count: 2, marksPer: 5 }
    ]);
    expect(parsed.dueDate).toBeInstanceOf(Date);
  });

  it("rejects missing question types", () => {
    expect(() =>
      parseAssignmentForm({
        subject: "Science",
        class: "7",
        dueDate: "2026-06-10",
        questionTypes: "[]"
      })
    ).toThrow();
  });
});
