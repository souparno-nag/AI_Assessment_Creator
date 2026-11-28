import { describe, expect, it } from "vitest";
import {
  MARKS_LIMITS,
  QUESTION_COUNT_LIMITS,
  QUESTION_TYPE_OPTIONS,
  buildAssignmentFormData,
  buildAssignmentTitle,
  calculateTotals,
  classPhrase,
  describeQuestionMix,
  formValuesFromSummary,
  formatDueDate,
  formatFileSize,
  getNextUnusedType,
  mapServerIssues,
  questionNoun,
  readTextPreview,
  stepValue,
  submissionFromSummary,
  type AssignmentSubmission
} from "@/lib/assignment-form";
import { describeApiError, ApiError, NETWORK_ERROR_MESSAGE, SERVER_ERROR_MESSAGE } from "@/lib/api";
import { formatDate, formatRelativeTime, formatSent, formatShortDate, isValidISODate } from "@/lib/date";
import { daysFromToday, makeSummary } from "@/test/factories";

const submission = (overrides: Partial<AssignmentSubmission> = {}): AssignmentSubmission => ({
  subject: " Science ",
  class: "Grade 8",
  topic: "",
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
    expect(calculateTotals(undefined)).toEqual({ totalQuestions: 0, totalMarks: 0 });
  });
});

describe("buildAssignmentFormData", () => {
  it("serialises questionTypes as JSON and trims text", () => {
    const formData = buildAssignmentFormData(submission({ additionalInstructions: "  3 hour paper " }));

    expect(formData.get("subject")).toBe("Science");
    expect(formData.get("class")).toBe("Grade 8");
    expect(formData.get("additionalInstructions")).toBe("3 hour paper");
    expect(JSON.parse(formData.get("questionTypes") as string)).toEqual([
      { type: "Multiple Choice Questions", count: 4, marksPer: 1 },
      { type: "Short Questions", count: 3, marksPer: 2 }
    ]);
  });

  it("sends the topic as the title, or Subject, Class without one", () => {
    expect(buildAssignmentFormData(submission({ topic: " Light " })).get("title")).toBe("Light");
    expect(buildAssignmentFormData(submission()).get("title")).toBe("Science, Grade 8");
  });

  it("sends the due date as YYYY-MM-DD", () => {
    expect(buildAssignmentFormData(submission()).get("dueDate")).toBe("2030-06-21");
    expect(buildAssignmentFormData(submission({ dueDate: new Date(2030, 0, 5) })).get("dueDate")).toBe("2030-01-05");
  });

  it("only includes the file and instructions when present", () => {
    const withoutFile = buildAssignmentFormData(submission());
    expect(withoutFile.has("file")).toBe(false);
    expect(withoutFile.has("additionalInstructions")).toBe(false);

    const file = new File(["hello"], "notes.txt", { type: "text/plain" });
    const sent = buildAssignmentFormData(submission({ file })).get("file");

    expect(sent).toBeInstanceOf(File);
    expect((sent as File).name).toBe("notes.txt");
  });
});

describe("stored briefs", () => {
  it("turns a stored brief back into form values", () => {
    const values = formValuesFromSummary(makeSummary({ instructions: "One hour", topic: "Light" }));

    expect(values).toMatchObject({
      subject: "Science",
      class: "Grade 8",
      topic: "Light",
      file: null,
      additionalInstructions: "One hour"
    });
    expect(values.questionTypes).toEqual([
      { type: "Multiple Choice Questions", count: 10, marksPer: 1 },
      { type: "Short Questions", count: 5, marksPer: 2 }
    ]);
  });

  it("clears a due date that has passed and drops unknown kinds", () => {
    const values = formValuesFromSummary(
      makeSummary({ dueDate: daysFromToday(-2), questionTypes: [{ type: "Essay", count: 2, marksPer: 5 }] })
    );

    expect(values.dueDate).toBe("");
    expect(values.questionTypes).toEqual([{ type: "Multiple Choice Questions", count: 5, marksPer: 1 }]);
  });

  it("turns a stored brief into a submission without a file", () => {
    const formData = buildAssignmentFormData(submissionFromSummary(makeSummary({ fileName: "notes.pdf" })));

    expect(formData.get("title")).toBe("Electricity and circuits");
    expect(formData.has("file")).toBe(false);
  });
});

describe("wording", () => {
  it("names questions in singular and plural", () => {
    expect(questionNoun("Short Questions", 1)).toBe("short-answer question");
    expect(questionNoun("Numerical Problems", 3)).toBe("numerical problems");
  });

  it("summarises a question mix", () => {
    expect(
      describeQuestionMix([
        { type: "Multiple Choice Questions", count: 10, marksPer: 1 },
        { type: "Diagram/Graph-Based Questions", count: 2, marksPer: 4 }
      ])
    ).toBe("10 multiple choice, 2 diagram or graph");
  });

  it("builds titles", () => {
    expect(buildAssignmentTitle("Science", "Grade 8", "")).toBe("Science, Grade 8");
    expect(buildAssignmentTitle("Science", "Grade 8", "Light")).toBe("Light");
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
  it("returns the first kind not used yet, or undefined when all are used", () => {
    expect(getNextUnusedType([{ type: QUESTION_TYPE_OPTIONS[0] }])).toBe(QUESTION_TYPE_OPTIONS[1]);
    expect(getNextUnusedType([{ type: QUESTION_TYPE_OPTIONS[1] }])).toBe(QUESTION_TYPE_OPTIONS[0]);
    expect(getNextUnusedType(QUESTION_TYPE_OPTIONS.map((type) => ({ type })))).toBeUndefined();
  });
});

describe("mapServerIssues", () => {
  it("maps known paths to fields, title to topic, and the rest to form errors", () => {
    expect(
      mapServerIssues([
        { path: ["subject"], message: "Required" },
        { path: ["title"], message: "Too long" },
        { path: ["questionTypes", 1, "count"], message: "Too small" },
        { path: ["questionTypes"], message: "Expected array" },
        { path: ["somethingElse"], message: "Odd" }
      ])
    ).toEqual({
      fieldErrors: [
        { name: "subject", message: "Required" },
        { name: "topic", message: "Too long" },
        { name: "questionTypes.1.count", message: "Too small" }
      ],
      formErrors: ["Expected array", "Odd"]
    });
  });
});

describe("describeApiError", () => {
  it("words network, server and other failures", () => {
    expect(describeApiError(new ApiError(0, "x"))).toBe(NETWORK_ERROR_MESSAGE);
    expect(describeApiError(new ApiError(503, "x"))).toBe(SERVER_ERROR_MESSAGE);
    expect(describeApiError(new ApiError(409, "Already exists"))).toBe("Already exists");
    expect(describeApiError(new Error("boom"))).toBe(SERVER_ERROR_MESSAGE);
  });
});

describe("dates and files", () => {
  it("formats dates", () => {
    expect(formatDate("2025-06-21")).toBe("21 Jun 2025");
    expect(formatShortDate("2025-06-21")).toBe("21 Jun");
    expect(isValidISODate("2028-02-29")).toBe(true);
    expect(isValidISODate("2027-02-29")).toBe(false);
  });

  it("formats relative times", () => {
    const now = new Date(2030, 5, 21, 15, 0);
    expect(formatRelativeTime(new Date(2030, 5, 21, 14, 59, 30).toISOString(), now)).toBe("Just now");
    expect(formatRelativeTime(new Date(2030, 5, 21, 14, 50).toISOString(), now)).toBe("10 min ago");
    expect(formatRelativeTime(new Date(2030, 5, 21, 11, 0).toISOString(), now)).toBe("4 h ago");
    expect(formatRelativeTime(new Date(2030, 5, 20, 18, 0).toISOString(), now)).toBe("Yesterday");
    expect(formatRelativeTime(new Date(2030, 5, 12, 18, 0).toISOString(), now)).toBe("12 Jun");
  });

  it("says when a paper was sent", () => {
    const now = new Date(2030, 5, 21, 15, 0);
    expect(formatSent(new Date(2030, 5, 21, 14, 59, 50).toISOString(), now)).toBe("Sent just now");
    expect(formatSent(new Date(2030, 5, 20, 9, 0).toISOString(), now)).toBe("Sent yesterday");
    expect(formatSent(new Date(2030, 5, 12, 9, 0).toISOString(), now)).toBe("Sent 12 Jun");
  });

  it("formats file sizes", () => {
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(2048)).toBe("2 KB");
    expect(formatFileSize(5 * 1024 * 1024)).toBe("5.0 MB");
  });

  it("reads the first non-empty lines of a text file", async () => {
    const file = new File(["Line one\n\nLine two\r\nLine three\nLine four"], "notes.md");
    await expect(readTextPreview(file)).resolves.toEqual(["Line one", "Line two", "Line three"]);
  });
});

describe("classPhrase", () => {
  it("reads a bare number or Roman numeral as a class", () => {
    expect(classPhrase("9")).toBe("Class 9");
    expect(classPhrase(" 12 ")).toBe("Class 12");
    expect(classPhrase("ix")).toBe("Class IX");
  });

  it("keeps anything else as typed", () => {
    expect(classPhrase("Grade 8")).toBe("Grade 8");
    expect(classPhrase("8B")).toBe("8B");
    expect(classPhrase("Class 10")).toBe("Class 10");
  });

  it("uses it in the fallback title", () => {
    expect(buildAssignmentTitle("Mathematics", "9")).toBe("Mathematics, Class 9");
  });
});
