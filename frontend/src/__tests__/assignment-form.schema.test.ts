import { describe, expect, it } from "vitest";
import {
  COUNT_ERROR,
  FILE_SIZE_ERROR,
  FILE_TYPE_ERROR,
  MARKS_ERROR,
  MAX_FILE_SIZE,
  assignmentFormSchema,
  type AssignmentFormValues
} from "@/lib/assignment-form";
import { todayISO } from "@/lib/date";
import { daysFromToday } from "@/test/factories";

const validForm = (overrides: Partial<AssignmentFormValues> = {}): AssignmentFormValues => ({
  subject: "Science",
  class: "Grade 8",
  topic: "",
  file: null,
  dueDate: daysFromToday(7),
  questionTypes: [
    { type: "Multiple Choice Questions", count: 5, marksPer: 1 },
    { type: "Short Questions", count: 3, marksPer: 2 }
  ],
  additionalInstructions: "",
  ...overrides
});

/** Messages for issues at a dotted path, e.g. `questionTypes.0.count`. */
function errorsAt(values: unknown, path: string) {
  const result = assignmentFormSchema.safeParse(values);
  if (result.success) {
    return [];
  }
  return result.error.issues.filter((issue) => issue.path.join(".") === path).map((issue) => issue.message);
}

const row = (overrides: Partial<AssignmentFormValues["questionTypes"][number]>) =>
  validForm({ questionTypes: [{ type: "Multiple Choice Questions", count: 5, marksPer: 1, ...overrides }] });

describe("assignmentFormSchema", () => {
  it("accepts a valid brief and trims text", () => {
    const result = assignmentFormSchema.safeParse(
      validForm({ subject: "  Science ", class: " 8B ", topic: " Light ", additionalInstructions: "  1 hour " })
    );

    expect(result.success).toBe(true);
    expect(result.success && result.data).toMatchObject({
      subject: "Science",
      class: "8B",
      topic: "Light",
      additionalInstructions: "1 hour"
    });
  });

  it("accepts today as the due date and an empty topic", () => {
    expect(assignmentFormSchema.safeParse(validForm({ dueDate: todayISO(), topic: "" })).success).toBe(true);
  });

  it.each([
    ["subject", "Add a subject"],
    ["class", "Add the class"]
  ] as const)("rejects an empty or blank %s", (field, message) => {
    expect(errorsAt(validForm({ [field]: "" }), field)).toEqual([message]);
    expect(errorsAt(validForm({ [field]: "   " }), field)).toEqual([message]);
  });

  it("rejects subject, class and topic longer than 100 characters", () => {
    expect(errorsAt(validForm({ subject: "x".repeat(101) }), "subject")).toHaveLength(1);
    expect(errorsAt(validForm({ class: "x".repeat(101) }), "class")).toHaveLength(1);
    expect(errorsAt(validForm({ topic: "x".repeat(101) }), "topic")).toEqual(["Keep the topic under 100 characters"]);
  });

  it("rejects a missing, malformed or past due date", () => {
    expect(errorsAt(validForm({ dueDate: "" }), "dueDate")).toEqual(["Pick a due date"]);
    expect(errorsAt(validForm({ dueDate: "2030-02-30" }), "dueDate")).toEqual(["Enter a real date"]);
    expect(errorsAt(validForm({ dueDate: daysFromToday(-1) }), "dueDate")).toEqual([
      "Pick a due date that isn't in the past"
    ]);
  });

  it.each([0, -3, 2.5, Number.NaN, 51])("rejects a question count of %s", (count) => {
    expect(errorsAt(row({ count }), "questionTypes.0.count")).toEqual([COUNT_ERROR]);
  });

  it.each([0, -1, 1.5, Number.NaN, 21])("rejects marks of %s", (marksPer) => {
    expect(errorsAt(row({ marksPer }), "questionTypes.0.marksPer")).toEqual([MARKS_ERROR]);
  });

  it("accepts the limits themselves", () => {
    expect(assignmentFormSchema.safeParse(row({ count: 50, marksPer: 20 })).success).toBe(true);
    expect(assignmentFormSchema.safeParse(row({ count: 1, marksPer: 1 })).success).toBe(true);
  });

  it("rejects a brief without question types", () => {
    expect(errorsAt(validForm({ questionTypes: [] }), "questionTypes")).toEqual(["Add at least one kind of question"]);
  });

  it("rejects a repeated kind of question on the repeated row", () => {
    const values = validForm({
      questionTypes: [
        { type: "Short Questions", count: 2, marksPer: 2 },
        { type: "Numerical Problems", count: 2, marksPer: 2 },
        { type: "Short Questions", count: 1, marksPer: 5 }
      ]
    });

    expect(errorsAt(values, "questionTypes.2.type")).toEqual(["This kind of question is already in the paper"]);
    expect(errorsAt(values, "questionTypes.0.type")).toEqual([]);
  });

  it("rejects an unknown kind of question", () => {
    expect(errorsAt(row({ type: "Essay" as never }), "questionTypes.0.type")).toEqual(["Choose a kind of question"]);
  });

  it("rejects instructions over 1000 characters", () => {
    expect(errorsAt(validForm({ additionalInstructions: "a".repeat(1001) }), "additionalInstructions")).toHaveLength(1);
  });

  it("checks the optional file's type and size", () => {
    const pdf = new File(["%PDF"], "notes.pdf", { type: "application/pdf" });
    const image = new File(["png"], "photo.png", { type: "image/png" });
    const huge = new File(["x"], "big.txt", { type: "text/plain" });
    Object.defineProperty(huge, "size", { value: MAX_FILE_SIZE + 1 });

    expect(assignmentFormSchema.safeParse(validForm({ file: pdf })).success).toBe(true);
    expect(errorsAt(validForm({ file: image }), "file")).toEqual([FILE_TYPE_ERROR]);
    expect(errorsAt(validForm({ file: huge }), "file")).toEqual([FILE_SIZE_ERROR]);
  });
});
