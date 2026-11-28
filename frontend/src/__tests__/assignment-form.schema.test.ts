import { describe, expect, it } from "vitest";
import {
  FILE_SIZE_ERROR,
  FILE_TYPE_ERROR,
  MAX_FILE_SIZE,
  assignmentFormSchema,
  type AssignmentFormValues
} from "@/lib/assignment-form";
import { toISODate, todayISO } from "@/lib/date";

const daysFromToday = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toISODate(date);
};

const validForm = (overrides: Partial<AssignmentFormValues> = {}): AssignmentFormValues => ({
  subject: "Science",
  class: "Grade 8",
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
  return result.error.issues
    .filter((issue) => issue.path.join(".") === path)
    .map((issue) => issue.message);
}

const row = (overrides: Partial<AssignmentFormValues["questionTypes"][number]>) =>
  validForm({ questionTypes: [{ type: "Multiple Choice Questions", count: 5, marksPer: 1, ...overrides }] });

describe("assignmentFormSchema", () => {
  it("accepts a valid form and trims text fields", () => {
    const result = assignmentFormSchema.safeParse(
      validForm({ subject: "  Science ", class: " 8B ", additionalInstructions: "  3 hours " })
    );

    expect(result.success).toBe(true);
    expect(result.success && result.data).toMatchObject({
      subject: "Science",
      class: "8B",
      additionalInstructions: "3 hours"
    });
  });

  it("accepts today as the due date", () => {
    expect(assignmentFormSchema.safeParse(validForm({ dueDate: todayISO() })).success).toBe(true);
  });

  it.each([
    ["subject", "Subject is required"],
    ["class", "Class is required"]
  ] as const)("rejects an empty or blank %s", (field, message) => {
    expect(errorsAt(validForm({ [field]: "" }), field)).toEqual([message]);
    expect(errorsAt(validForm({ [field]: "   " }), field)).toEqual([message]);
  });

  it("rejects subject and class longer than 100 characters", () => {
    expect(errorsAt(validForm({ subject: "x".repeat(101) }), "subject")).toHaveLength(1);
    expect(errorsAt(validForm({ class: "x".repeat(101) }), "class")).toHaveLength(1);
  });

  it("rejects a missing, malformed or past due date", () => {
    expect(errorsAt(validForm({ dueDate: "" }), "dueDate")).toEqual(["Due date is required"]);
    expect(errorsAt(validForm({ dueDate: "2030-02-30" }), "dueDate")).toEqual(["Enter a valid date"]);
    expect(errorsAt(validForm({ dueDate: daysFromToday(-1) }), "dueDate")).toEqual([
      "Due date must be today or later"
    ]);
  });

  it.each([0, -3, 2.5, Number.NaN])("rejects a question count of %s", (count) => {
    expect(errorsAt(row({ count }), "questionTypes.0.count")).toHaveLength(1);
  });

  it.each([0, -1, 1.5, Number.NaN])("rejects marks of %s", (marksPer) => {
    expect(errorsAt(row({ marksPer }), "questionTypes.0.marksPer")).toHaveLength(1);
  });

  it("rejects values above the stepper limits", () => {
    expect(errorsAt(row({ count: 51 }), "questionTypes.0.count")).toEqual(["At most 50 questions"]);
    expect(errorsAt(row({ marksPer: 21 }), "questionTypes.0.marksPer")).toEqual(["At most 20 marks"]);
  });

  it("rejects a form without question types", () => {
    expect(errorsAt(validForm({ questionTypes: [] }), "questionTypes")).toEqual([
      "Add at least one question type"
    ]);
  });

  it("rejects duplicate question types on the repeated row", () => {
    const values = validForm({
      questionTypes: [
        { type: "Short Questions", count: 2, marksPer: 2 },
        { type: "Numerical Problems", count: 2, marksPer: 2 },
        { type: "Short Questions", count: 1, marksPer: 5 }
      ]
    });

    expect(errorsAt(values, "questionTypes.2.type")).toEqual(["This question type is already added"]);
    expect(errorsAt(values, "questionTypes.0.type")).toEqual([]);
  });

  it("rejects an unknown question type", () => {
    expect(errorsAt(row({ type: "Essay" as never }), "questionTypes.0.type")).toEqual([
      "Choose a question type"
    ]);
  });

  it("rejects instructions over 1000 characters", () => {
    expect(
      errorsAt(validForm({ additionalInstructions: "a".repeat(1001) }), "additionalInstructions")
    ).toHaveLength(1);
  });

  it("validates the optional file's type and size", () => {
    const pdf = new File(["%PDF"], "notes.pdf", { type: "application/pdf" });
    const image = new File(["png"], "photo.png", { type: "image/png" });
    const huge = new File(["x"], "big.txt", { type: "text/plain" });
    Object.defineProperty(huge, "size", { value: MAX_FILE_SIZE + 1 });

    expect(assignmentFormSchema.safeParse(validForm({ file: pdf })).success).toBe(true);
    expect(errorsAt(validForm({ file: image }), "file")).toEqual([FILE_TYPE_ERROR]);
    expect(errorsAt(validForm({ file: huge }), "file")).toEqual([FILE_SIZE_ERROR]);
  });
});
