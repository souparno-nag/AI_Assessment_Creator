import { z } from "zod";
import type { ApiIssue, QuestionTypeInput } from "@/types/assignment";
import { isValidISODate, toISODate, todayISO } from "./date";

export const QUESTION_TYPE_OPTIONS = [
  "Multiple Choice Questions",
  "Short Questions",
  "Diagram/Graph-Based Questions",
  "Numerical Problems"
] as const;

export type QuestionTypeOption = (typeof QUESTION_TYPE_OPTIONS)[number];

export type NumberLimits = { min: number; max: number };

export const QUESTION_COUNT_LIMITS: NumberLimits = { min: 1, max: 50 };
export const MARKS_LIMITS: NumberLimits = { min: 1, max: 20 };
export const TEXT_FIELD_MAX = 100;
export const INSTRUCTIONS_MAX = 1000;

export const MAX_FILE_SIZE = 10 * 1024 * 1024;
/** The backend can only extract text from these, so images are deliberately not accepted. */
export const ACCEPTED_FILE_TYPES: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  "text/plain": [".txt"],
  "text/markdown": [".md"]
};
const ACCEPTED_EXTENSIONS = Object.values(ACCEPTED_FILE_TYPES).flat();
const TEXT_EXTENSIONS = [".txt", ".md"];

export const FILE_TYPE_ERROR = "Only PDF, TXT or MD files are supported.";
export const FILE_SIZE_ERROR = "File is larger than 10MB.";
export const FILE_COUNT_ERROR = "Upload a single file.";

const hasExtension = (name: string, extensions: string[]) => {
  const lower = name.toLowerCase();
  return extensions.some((extension) => lower.endsWith(extension));
};

export function isTextFile(file: Pick<File, "name">) {
  return hasExtension(file.name, TEXT_EXTENSIONS);
}

/** Returns a user-facing error for an unsupported file, or `null` when it is acceptable. */
export function getFileError(file: Pick<File, "name" | "size">): string | null {
  if (!hasExtension(file.name, ACCEPTED_EXTENSIONS)) {
    return FILE_TYPE_ERROR;
  }

  if (file.size > MAX_FILE_SIZE) {
    return FILE_SIZE_ERROR;
  }

  return null;
}

const requiredText = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(TEXT_FIELD_MAX, `${label} must be ${TEXT_FIELD_MAX} characters or fewer`);

const wholeNumber = (
  messages: { missing: string; integer: string; min: string; max: string },
  limits: NumberLimits
) =>
  z
    .number({ invalid_type_error: messages.missing, required_error: messages.missing })
    .int(messages.integer)
    .min(limits.min, messages.min)
    .max(limits.max, messages.max);

export const questionTypeRowSchema = z.object({
  type: z.enum(QUESTION_TYPE_OPTIONS, {
    errorMap: () => ({ message: "Choose a question type" })
  }),
  count: wholeNumber(
    {
      missing: "Enter the number of questions",
      integer: "Number of questions must be a whole number",
      min: `At least ${QUESTION_COUNT_LIMITS.min} question`,
      max: `At most ${QUESTION_COUNT_LIMITS.max} questions`
    },
    QUESTION_COUNT_LIMITS
  ),
  marksPer: wholeNumber(
    {
      missing: "Enter the marks",
      integer: "Marks must be a whole number",
      min: `At least ${MARKS_LIMITS.min} mark`,
      max: `At most ${MARKS_LIMITS.max} marks`
    },
    MARKS_LIMITS
  )
});

const fileSchema = z
  .custom<File>((value) => typeof File !== "undefined" && value instanceof File, {
    message: "Invalid file"
  })
  .superRefine((file, ctx) => {
    const error = getFileError(file);

    if (error) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: error });
    }
  });

export const assignmentFormSchema = z.object({
  subject: requiredText("Subject"),
  class: requiredText("Class"),
  file: fileSchema.nullable(),
  dueDate: z.string().superRefine((value, ctx) => {
    if (!value) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Due date is required" });
    } else if (!isValidISODate(value)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Enter a valid date" });
    } else if (value < todayISO()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Due date must be today or later"
      });
    }
  }),
  questionTypes: z
    .array(questionTypeRowSchema)
    .min(1, "Add at least one question type")
    .superRefine((rows, ctx) => {
      const seen = new Set<string>();

      rows.forEach((row, index) => {
        if (seen.has(row.type)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "This question type is already added",
            path: [index, "type"]
          });
        }

        seen.add(row.type);
      });
    }),
  additionalInstructions: z
    .string()
    .trim()
    .max(INSTRUCTIONS_MAX, `Keep it under ${INSTRUCTIONS_MAX} characters`)
});

export type AssignmentFormValues = z.infer<typeof assignmentFormSchema>;
export type QuestionTypeRow = AssignmentFormValues["questionTypes"][number];

export function createDefaultValues(): AssignmentFormValues {
  return {
    subject: "",
    class: "",
    file: null,
    dueDate: "",
    questionTypes: [{ type: QUESTION_TYPE_OPTIONS[0], count: 5, marksPer: 1 }],
    additionalInstructions: ""
  };
}

const finiteOrZero = (value: number) => (Number.isFinite(value) ? value : 0);

/** Live totals; rows still being typed (`NaN`) count as zero. */
export function calculateTotals(rows: ReadonlyArray<Partial<QuestionTypeInput>> = []) {
  return rows.reduce(
    (totals, row) => {
      const count = finiteOrZero(Number(row.count));
      const marksPer = finiteOrZero(Number(row.marksPer));

      return {
        totalQuestions: totals.totalQuestions + count,
        totalMarks: totals.totalMarks + count * marksPer
      };
    },
    { totalQuestions: 0, totalMarks: 0 }
  );
}

export function clampToLimits(value: number, limits: NumberLimits) {
  if (!Number.isFinite(value)) {
    return limits.min;
  }

  return Math.min(limits.max, Math.max(limits.min, Math.trunc(value)));
}

/** The value a stepper's − / + button moves to (empty input starts from the minimum). */
export function stepValue(current: number, delta: number, limits: NumberLimits) {
  if (!Number.isFinite(current)) {
    return limits.min;
  }

  return clampToLimits(Math.trunc(current) + delta, limits);
}

export function getNextUnusedType(
  rows: ReadonlyArray<{ type?: string }>
): QuestionTypeOption | undefined {
  const used = new Set(rows.map((row) => row.type));
  return QUESTION_TYPE_OPTIONS.find((option) => !used.has(option));
}

/** Matches the backend's default so the list and the server agree on the title. */
export function buildAssignmentTitle(subject: string, className: string) {
  return `${subject.trim()} ${className.trim()} Assignment`;
}

/** Normalises a date input value (or `Date`) to `YYYY-MM-DD`. */
export function formatDueDate(value: string | Date) {
  if (value instanceof Date) {
    return toISODate(value);
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : toISODate(parsed);
}

export type AssignmentSubmission = Omit<AssignmentFormValues, "dueDate" | "questionTypes"> & {
  dueDate: string | Date;
  questionTypes: QuestionTypeInput[];
};

/** Builds the multipart body expected by `POST /api/assignments`. */
export function buildAssignmentFormData(values: AssignmentSubmission): FormData {
  const formData = new FormData();
  const subject = values.subject.trim();
  const className = values.class.trim();
  const instructions = values.additionalInstructions.trim();

  formData.append("title", buildAssignmentTitle(subject, className));
  formData.append("subject", subject);
  formData.append("class", className);
  formData.append("dueDate", formatDueDate(values.dueDate));
  formData.append(
    "questionTypes",
    JSON.stringify(
      values.questionTypes.map(({ type, count, marksPer }) => ({ type, count, marksPer }))
    )
  );

  if (instructions) {
    formData.append("additionalInstructions", instructions);
  }

  if (values.file) {
    formData.append("file", values.file, values.file.name);
  }

  return formData;
}

const TOP_LEVEL_FIELDS = ["subject", "class", "dueDate", "additionalInstructions", "file"] as const;
const ROW_FIELDS = ["type", "count", "marksPer"] as const;

type TopLevelField = (typeof TOP_LEVEL_FIELDS)[number];
type RowField = (typeof ROW_FIELDS)[number];

export type ServerFieldName = TopLevelField | `questionTypes.${number}.${RowField}`;

/** Splits backend Zod issues into field errors the form can show inline and form-level messages. */
export function mapServerIssues(issues: ApiIssue[]) {
  const fieldErrors: { name: ServerFieldName; message: string }[] = [];
  const formErrors: string[] = [];

  for (const issue of issues) {
    const [head, index, key] = issue.path;

    if (
      issue.path.length === 1 &&
      (TOP_LEVEL_FIELDS as readonly unknown[]).includes(head)
    ) {
      fieldErrors.push({ name: head as TopLevelField, message: issue.message });
    } else if (
      head === "questionTypes" &&
      typeof index === "number" &&
      (ROW_FIELDS as readonly unknown[]).includes(key)
    ) {
      fieldErrors.push({
        name: `questionTypes.${index}.${key as RowField}`,
        message: issue.message
      });
    } else {
      formErrors.push(issue.message);
    }
  }

  return { fieldErrors, formErrors };
}

export function formatFileSize(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** First `lineCount` non-empty lines of a text file, for the upload preview. */
export function readTextPreview(file: Blob, lineCount = 3): Promise<string[]> {
  return new Promise((resolve) => {
    const reader = new FileReader();

    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      resolve(
        text
          .split(/\r?\n/)
          .map((line) => line.trimEnd())
          .filter((line) => line.trim().length > 0)
          .slice(0, lineCount)
      );
    };
    reader.onerror = () => resolve([]);
    reader.readAsText(file.slice(0, 16 * 1024));
  });
}
