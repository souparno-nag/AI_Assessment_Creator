import { describe, expect, it } from "vitest";
import {
  MARKS_LIMITS,
  QUESTION_COUNT_LIMITS,
  QUESTION_TYPE_OPTIONS,
  buildAssignmentFormData,
  calculateTotals,
  formatDueDate,
  formatFileSize,
  getNextUnusedType,
  mapServerIssues,
  readTextPreview,
  stepValue,
  type AssignmentSubmission
} from "@/lib/assignment-form";
import { formatDisplayDate, isValidISODate } from "@/lib/date";

const submission = (overrides: Partial<AssignmentSubmission> = {}): AssignmentSubmission => ({
  subject: " Science ",
  class: "Grade 8",
  file: null,
  dueDate: "2030-06-21",
  questionTypes: [
    { type: "Multiple Choice Questions", count: 4, marksPer: 1 },
    { type: "Short Questions", count: 3, marksPer: 2 }
  ],
  additionalInstructions: "",
  ...overrides
});

describe("calculateTotals", () => {
  it("sums questions and count × marks", () => {
    expect(
      calculateTotals([
        { count: 4, marksPer: 1 },
        { count: 3, marksPer: 2 },
        { count: 5, marksPer: 5 },
        { count: 5, marksPer: 5 }
      ])
    ).toEqual({ totalQuestions: 17, totalMarks: 60 });
  });

  it("treats empty or half-typed values as zero", () => {
    expect(calculateTotals([{ count: Number.NaN, marksPer: 2 }, { count: 2, marksPer: Number.NaN }])).toEqual({
      totalQuestions: 2,
      totalMarks: 0
    });
    expect(calculateTotals([])).toEqual({ totalQuestions: 0, totalMarks: 0 });
    expect(calculateTotals(undefined)).toEqual({ totalQuestions: 0, totalMarks: 0 });
  });
});

describe("buildAssignmentFormData", () => {
  it("serialises questionTypes as JSON and trims text", () => {
    const formData = buildAssignmentFormData(submission({ additionalInstructions: "  3 hour paper " }));

    expect(formData.get("subject")).toBe("Science");
    expect(formData.get("class")).toBe("Grade 8");
    expect(formData.get("title")).toBe("Science Grade 8 Assignment");
    expect(formData.get("additionalInstructions")).toBe("3 hour paper");
    expect(JSON.parse(formData.get("questionTypes") as string)).toEqual([
      { type: "Multiple Choice Questions", count: 4, marksPer: 1 },
      { type: "Short Questions", count: 3, marksPer: 2 }
    ]);
  });

  it("sends the due date as YYYY-MM-DD", () => {
    expect(buildAssignmentFormData(submission()).get("dueDate")).toBe("2030-06-21");
    expect(buildAssignmentFormData(submission({ dueDate: new Date(2030, 0, 5) })).get("dueDate")).toBe(
      "2030-01-05"
    );
  });

  it("only includes the file and instructions when present", () => {
    const withoutFile = buildAssignmentFormData(submission());
    expect(withoutFile.has("file")).toBe(false);
    expect(withoutFile.has("additionalInstructions")).toBe(false);

    const file = new File(["hello"], "notes.txt", { type: "text/plain" });
    const withFile = buildAssignmentFormData(submission({ file }));
    const sent = withFile.get("file");

    expect(sent).toBeInstanceOf(File);
    expect((sent as File).name).toBe("notes.txt");
  });
});

describe("formatDueDate", () => {
  it("normalises strings and dates", () => {
    expect(formatDueDate("2030-12-01")).toBe("2030-12-01");
    expect(formatDueDate(new Date(2030, 11, 1))).toBe("2030-12-01");
  });
});

describe("stepValue", () => {
  it("clamps to the limits", () => {
    expect(stepValue(50, 1, QUESTION_COUNT_LIMITS)).toBe(50);
    expect(stepValue(1, -1, QUESTION_COUNT_LIMITS)).toBe(1);
    expect(stepValue(70, -1, QUESTION_COUNT_LIMITS)).toBe(50);
    expect(stepValue(19, 1, MARKS_LIMITS)).toBe(20);
    expect(stepValue(20, 1, MARKS_LIMITS)).toBe(20);
  });

  it("starts an empty value from the minimum", () => {
    expect(stepValue(Number.NaN, 1, MARKS_LIMITS)).toBe(1);
    expect(stepValue(Number.NaN, -1, MARKS_LIMITS)).toBe(1);
  });
});

describe("getNextUnusedType", () => {
  it("returns the first type not used yet, or undefined when all are used", () => {
    expect(getNextUnusedType([{ type: QUESTION_TYPE_OPTIONS[0] }])).toBe(QUESTION_TYPE_OPTIONS[1]);
    expect(getNextUnusedType([{ type: QUESTION_TYPE_OPTIONS[1] }])).toBe(QUESTION_TYPE_OPTIONS[0]);
    expect(getNextUnusedType(QUESTION_TYPE_OPTIONS.map((type) => ({ type })))).toBeUndefined();
  });
});

describe("mapServerIssues", () => {
  it("maps known paths to fields and the rest to form errors", () => {
    expect(
      mapServerIssues([
        { path: ["subject"], message: "Required" },
        { path: ["questionTypes", 1, "count"], message: "Too small" },
        { path: ["questionTypes"], message: "Expected array" },
        { path: ["title"], message: "Bad title" }
      ])
    ).toEqual({
      fieldErrors: [
        { name: "subject", message: "Required" },
        { name: "questionTypes.1.count", message: "Too small" }
      ],
      formErrors: ["Expected array", "Bad title"]
    });
  });
});

describe("misc helpers", () => {
  it("formats file sizes", () => {
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(2048)).toBe("2.0 KB");
    expect(formatFileSize(5 * 1024 * 1024)).toBe("5.0 MB");
  });

  it("formats display dates as DD-MM-YYYY", () => {
    expect(formatDisplayDate("2025-06-21")).toBe("21-06-2025");
    expect(formatDisplayDate(new Date(2025, 5, 20, 10).toISOString())).toBe("20-06-2025");
  });

  it("validates ISO dates", () => {
    expect(isValidISODate("2028-02-29")).toBe(true);
    expect(isValidISODate("2027-02-29")).toBe(false);
    expect(isValidISODate("21-06-2025")).toBe(false);
  });

  it("reads the first non-empty lines of a text file", async () => {
    const file = new File(["Line one\n\nLine two\r\nLine three\nLine four"], "notes.md");
    await expect(readTextPreview(file)).resolves.toEqual(["Line one", "Line two", "Line three"]);
  });
});
