import { z } from "zod";
import type { ApiIssue, AssignmentSummary, QuestionTypeInput } from "@/types/assignment";
import { isValidISODate, toISODate, todayISO } from "./date";

/** Labels sent to the backend as `type`, with the words the brief sentence uses for them. */
export const QUESTION_TYPES = [
  { label: "Multiple Choice Questions", short: "multiple choice", one: "multiple-choice question", many: "multiple-choice questions" },
  { label: "Short Questions", short: "short answer", one: "short-answer question", many: "short-answer questions" },
  { label: "Diagram/Graph-Based Questions", short: "diagram or graph", one: "diagram or graph question", many: "diagram or graph questions" },
  { label: "Numerical Problems", short: "numerical", one: "numerical problem", many: "numerical problems" }
] as const;

export const QUESTION_TYPE_OPTIONS = QUESTION_TYPES.map((type) => type.label) as [
  (typeof QUESTION_TYPES)[number]["label"],
  ...(typeof QUESTION_TYPES)[number]["label"][]
];

export type QuestionTypeOption = (typeof QUESTION_TYPES)[number]["label"];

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

export const FILE_TYPE_ERROR = "Use a PDF, TXT or MD file. Prashna reads the text in it.";
export const FILE_SIZE_ERROR = "That file is over 10 MB. Attach a smaller one.";
export const FILE_COUNT_ERROR = "Attach one file at a time.";
export const COUNT_ERROR = "Use a whole number of questions from 1 to 50";
export const MARKS_ERROR = "Use whole marks from 1 to 20";

function typeMeta(label: string) {
  return QUESTION_TYPES.find((type) => type.label === label);
}

/** "multiple-choice question" / "multiple-choice questions" */
export function questionNoun(label: string, count: number) {
  const meta = typeMeta(label);

  if (!meta) {
    return label.toLowerCase();
  }

  return count === 1 ? meta.one : meta.many;
}

/** "10 multiple choice, 5 short answer" */
export function describeQuestionMix(rows: ReadonlyArray<QuestionTypeInput>) {
  return rows
    .map((row) => `${row.count} ${typeMeta(row.type)?.short ?? row.type.toLowerCase()}`)
    .join(", ");
}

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

const text = (required: string | null, tooLong: string) => {
  const base = z.string().trim();
  return (required ? base.min(1, required) : base).max(TEXT_FIELD_MAX, tooLong);
};

const wholeNumber = (message: string, limits: NumberLimits) =>
  z
    .number({ invalid_type_error: message, required_error: message })
    .int(message)
    .min(limits.min, message)
    .max(limits.max, message);

export const questionTypeRowSchema = z.object({
  type: z.enum(QUESTION_TYPE_OPTIONS, {
    errorMap: () => ({ message: "Choose a kind of question" })
  }),
  count: wholeNumber(COUNT_ERROR, QUESTION_COUNT_LIMITS),
  marksPer: wholeNumber(MARKS_ERROR, MARKS_LIMITS)
});

const fileSchema = z
  .custom<File>((value) => typeof File !== "undefined" && value instanceof File, {
    message: "Attach a file"
  })
  .superRefine((file, ctx) => {
    const error = getFileError(file);

    if (error) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: error });
    }
  });

export const assignmentFormSchema = z.object({
  subject: text("Add a subject", "Keep the subject under 100 characters"),
  class: text("Add the class", "Keep the class under 100 characters"),
  topic: text(null, "Keep the topic under 100 characters"),
  file: fileSchema.nullable(),
  dueDate: z.string().superRefine((value, ctx) => {
    if (!value) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Pick a due date" });
    } else if (!isValidISODate(value)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Enter a real date" });
    } else if (value < todayISO()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Pick a due date that isn't in the past" });
    }
  }),
  questionTypes: z
    .array(questionTypeRowSchema)
    .min(1, "Add at least one kind of question")
    .superRefine((rows, ctx) => {
      const seen = new Set<string>();

      rows.forEach((row, index) => {
        if (seen.has(row.type)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "This kind of question is already in the paper",
            path: [index, "type"]
          });
        }

        seen.add(row.type);
      });
    }),
  additionalInstructions: z
    .string()
    .trim()
    .max(INSTRUCTIONS_MAX, `Keep this under ${INSTRUCTIONS_MAX} characters`)
});

export type AssignmentFormValues = z.infer<typeof assignmentFormSchema>;
export type QuestionTypeRow = AssignmentFormValues["questionTypes"][number];

export function createDefaultValues(): AssignmentFormValues {
  return {
    subject: "",
    class: "",
    topic: "",
    file: null,
    dueDate: "",
    questionTypes: [{ type: QUESTION_TYPE_OPTIONS[0], count: 5, marksPer: 1 }],
    additionalInstructions: ""
  };
}

const isQuestionType = (value: string): value is QuestionTypeOption =>
  (QUESTION_TYPE_OPTIONS as readonly string[]).includes(value);

/** Form values for "Duplicate" and "Edit brief". A due date that has passed is cleared. */
export function formValuesFromSummary(summary: AssignmentSummary): AssignmentFormValues {
  const rows = summary.questionTypes
    .filter((row) => isQuestionType(row.type))
    .map((row) => ({ type: row.type as QuestionTypeOption, count: row.count, marksPer: row.marksPer }));

  return {
    subject: summary.subject,
    class: summary.class,
    topic: summary.topic,
    file: null,
    dueDate: summary.dueDate >= todayISO() ? summary.dueDate : "",
    questionTypes: rows.length > 0 ? rows : createDefaultValues().questionTypes,
    additionalInstructions: summary.instructions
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

/** The value a stepper's − / + button moves to (an empty input starts from the minimum). */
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

/**
 * The class as it reads in a sentence: a bare number or Roman numeral ("9", "IX") becomes
 * "Class 9" / "Class IX"; anything else ("Grade 8", "8B") is kept as typed.
 */
export function classPhrase(value: string) {
  const trimmed = value.trim();
  return /^(\d{1,2}|[ivxIVX]{1,4})$/.test(trimmed) ? `Class ${trimmed.toUpperCase()}` : trimmed;
}

/** The topic when there is one, otherwise "Subject, Class". Sent to the backend as `title`. */
export function buildAssignmentTitle(subject: string, className: string, topic = "") {
  return topic.trim() || `${subject.trim()}, ${classPhrase(className)}`;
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

/** A stored brief as a submission, for Regenerate and Try again (files are not kept). */
export function submissionFromSummary(summary: AssignmentSummary): AssignmentSubmission {
  return {
    subject: summary.subject,
    class: summary.class,
    topic: summary.topic,
    file: null,
    dueDate: summary.dueDate,
    questionTypes: summary.questionTypes,
    additionalInstructions: summary.instructions
  };
}

/** Builds the multipart body expected by `POST /api/assignments`. */
export function buildAssignmentFormData(values: AssignmentSubmission): FormData {
  const formData = new FormData();
  const subject = values.subject.trim();
  const className = values.class.trim();
  const instructions = values.additionalInstructions.trim();

  formData.append("title", buildAssignmentTitle(subject, className, values.topic));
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

const TOP_LEVEL_FIELDS = ["subject", "class", "topic", "dueDate", "additionalInstructions", "file"] as const;
const ROW_FIELDS = ["type", "count", "marksPer"] as const;

type TopLevelField = (typeof TOP_LEVEL_FIELDS)[number];
type RowField = (typeof ROW_FIELDS)[number];

export type ServerFieldName = TopLevelField | `questionTypes.${number}.${RowField}`;

/** Splits backend Zod issues into field errors the form can show inline and form-level messages. */
export function mapServerIssues(issues: ApiIssue[]) {
  const fieldErrors: { name: ServerFieldName; message: string }[] = [];
  const formErrors: string[] = [];

  for (const issue of issues) {
    const [rawHead, index, key] = issue.path;
    // The topic travels to the backend as `title`.
    const head = rawHead === "title" ? "topic" : rawHead;

    if (issue.path.length === 1 && (TOP_LEVEL_FIELDS as readonly unknown[]).includes(head)) {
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
    return `${Math.round(bytes / 1024)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** First `lineCount` non-empty lines of a text file, for the attachment preview. */
export function readTextPreview(file: Blob, lineCount = 3): Promise<string[]> {
  return new Promise((resolve) => {
    const reader = new FileReader();

    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      resolve(
        content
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

export const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);
