/**
 * The backend stores the model's JSON as-is, and models drift from the requested shape
 * (`name` instead of `title`, "Easy" instead of "easy", options written into the question).
 * This turns whatever came back into one predictable structure, or `null` if there is
 * nothing to show. The page never renders the raw response.
 */

export type Difficulty = "easy" | "moderate" | "hard";

export type PaperQuestion = {
  text: string;
  options: string[];
  marks: number | null;
  difficulty: Difficulty | null;
  /** The model answer for the answer key, or `null` when the model gave none. */
  answer: string | null;
};

export type PaperSection = {
  title: string;
  instructions: string;
  questions: PaperQuestion[];
};

export type Paper = {
  sections: PaperSection[];
  totalQuestions: number;
  /** Sum of the marks on the questions, or `null` if any question has none. */
  totalMarks: number | null;
  /** At least one question has an answer, so the paper can show an answer key. */
  hasAnswers: boolean;
};

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: "Easy",
  moderate: "Moderate",
  hard: "Hard"
};

type Raw = Record<string, unknown>;

const isObject = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function firstText(source: Raw, keys: string[]): string {
  for (const key of keys) {
    const value = source[key];

    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }

    if (typeof value === "number") {
      return String(value);
    }
  }

  return "";
}

function toDifficulty(value: unknown): Difficulty | null {
  if (typeof value !== "string") {
    return null;
  }

  const lower = value.trim().toLowerCase();

  if (["easy", "simple", "low"].includes(lower)) {
    return "easy";
  }

  if (["medium", "moderate", "average", "intermediate"].includes(lower)) {
    return "moderate";
  }

  if (["hard", "difficult", "challenging", "high"].includes(lower)) {
    return "hard";
  }

  return null;
}

function toMarks(value: unknown): number | null {
  const marks = typeof value === "string" ? Number.parseFloat(value) : value;
  return typeof marks === "number" && Number.isFinite(marks) && marks > 0 ? marks : null;
}

function toOption(value: unknown): string {
  if (typeof value === "string") {
    return value.trim();
  }

  if (isObject(value)) {
    return firstText(value, ["text", "option", "label", "value"]);
  }

  return "";
}

/** Strips a leading "a) " / "(b) " / "C. " marker from an option. */
const stripMarker = (option: string) => option.replace(/^\(?[a-dA-D][).:]\s+/, "").trim();

/**
 * Splits "Which is a conductor? (a) Rubber (b) Copper (c) Glass" into the stem and options.
 * Only runs with at least three markers in order from (a), so ordinary brackets and two-part
 * questions ("(a) series and (b) parallel") are left alone.
 */
export function splitInlineOptions(text: string): { stem: string; options: string[] } {
  const marker = /(?:^|\s)\(?([a-dA-D])\)\s+/g;
  const found: { letter: string; start: number; end: number }[] = [];
  let match: RegExpExecArray | null;

  while ((match = marker.exec(text)) !== null) {
    found.push({ letter: match[1].toLowerCase(), start: match.index, end: marker.lastIndex });
  }

  const inOrder =
    found.length >= 3 && found.every((item, index) => item.letter === "abcd"[index]);

  if (!inOrder) {
    return { stem: text, options: [] };
  }

  const options = found.map((item, index) =>
    text.slice(item.end, index + 1 < found.length ? found[index + 1].start : undefined).trim()
  );

  return { stem: text.slice(0, found[0].start).trim(), options };
}

const ANSWER_KEYS = ["answer", "answers", "solution", "correctAnswer", "correct_answer", "correctOption"] as const;

/**
 * The first usable answer, trimmed. A list of answers is joined. `answers` only counts when
 * it isn't the question's options: older papers listed their choices under `answers`.
 */
function toAnswer(source: Raw, answersAreOptions: boolean): string | null {
  for (const key of ANSWER_KEYS) {
    if (key === "answers" && answersAreOptions) {
      continue;
    }

    const value = source[key];
    const text = Array.isArray(value)
      ? value.map(toOption).filter(Boolean).join("; ")
      : typeof value === "number"
        ? String(value)
        : typeof value === "string"
          ? value.trim()
          : "";

    if (text) {
      return text;
    }
  }

  return null;
}

function toQuestion(value: unknown): PaperQuestion | null {
  if (typeof value === "string") {
    const { stem, options } = splitInlineOptions(value.trim());
    return stem ? { text: stem, options, marks: null, difficulty: null, answer: null } : null;
  }

  if (!isObject(value)) {
    return null;
  }

  const rawText = firstText(value, ["prompt", "question", "text", "questionText", "stem"]);
  const optionsKey = (["options", "choices", "answers"] as const).find((key) => Array.isArray(value[key]));
  const listed = optionsKey ? (value[optionsKey] as unknown[]) : undefined;
  let options = (listed ?? []).map(toOption).map(stripMarker).filter(Boolean);
  let text = rawText;

  if (options.length === 0) {
    ({ stem: text, options } = splitInlineOptions(rawText));
  }

  if (!text) {
    return null;
  }

  return {
    text,
    options,
    marks: toMarks(value.marks ?? value.mark ?? value.points),
    difficulty: toDifficulty(value.difficulty ?? value.level),
    answer: toAnswer(value, optionsKey === "answers")
  };
}

export const DURATION_STEP_MINUTES = 15;
export const MIN_DURATION_MINUTES = 15;
export const MAX_DURATION_MINUTES = 300;

/** The times a teacher can pick: 15 minutes to 5 hours, in steps of 15. */
export const DURATION_CHOICES = Array.from(
  { length: (MAX_DURATION_MINUTES - MIN_DURATION_MINUTES) / DURATION_STEP_MINUTES + 1 },
  (_, index) => MIN_DURATION_MINUTES + index * DURATION_STEP_MINUTES
);

/**
 * The default time allowed: 1.2 minutes a mark, rounded up to the next 15 minutes, and at
 * least 15 (20 marks → 30 minutes, 50 marks → 60). `null` when the total marks are unknown.
 */
export function defaultDurationMinutes(totalMarks: number | null): number | null {
  if (totalMarks === null) {
    return null;
  }

  // 1.2 minutes a mark, in hundredths so 0.1-style float error can't push it over a step.
  const minutes = Math.round(totalMarks * 120) / 100;
  return Math.max(MIN_DURATION_MINUTES, Math.ceil(minutes / DURATION_STEP_MINUTES) * DURATION_STEP_MINUTES);
}

/** The paper's time allowed: the teacher's own, else the default from its marks. */
export function paperDurationMinutes(totalMarks: number | null, chosen: number | null | undefined) {
  return chosen ?? defaultDurationMinutes(totalMarks);
}

const unit = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** "1 hour 30 minutes", "45 minutes", "2 hours". */
export function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;

  return [hours ? unit(hours, "hour", "hours") : "", rest || !hours ? unit(rest, "minute", "minutes") : ""]
    .filter(Boolean)
    .join(" ");
}

/**
 * How the class reads in the header: "Class 9" and "Grade 8" stand alone, while a value that
 * doesn't name itself ("8th") gets a "Class:" label. Takes `classPhrase` wording.
 */
export function classHeading(phrase: string): { label: string | null; value: string } {
  return /^[A-Za-z]/.test(phrase) ? { label: null, value: phrase } : { label: "Class", value: phrase };
}

/**
 * The school printed on the paper: the teacher's own, else the deployment's default
 * (`NEXT_PUBLIC_SCHOOL_NAME`). Empty when neither is set, and then the header leaves it out.
 */
export function schoolNameOrDefault(stored: string) {
  return stored.trim() || (process.env.NEXT_PUBLIC_SCHOOL_NAME ?? "").trim();
}

function fileSlug(title: string) {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60)
      .replace(/-+$/, "") || "question-paper"
  );
}

/** A safe download name, e.g. "electricity-and-circuits.pdf". */
export function pdfFileName(title: string) {
  return `${fileSlug(title)}.pdf`;
}

/** The answer key's download name, e.g. "electricity-and-circuits-answer-key.pdf". */
export function answerKeyFileName(title: string) {
  return `${fileSlug(title)}-answer-key.pdf`;
}

/** The number of each section's first question, so numbering runs on across sections. */
export function sectionStartNumbers(paper: Paper): number[] {
  return paper.sections.map(
    (_, index) =>
      1 + paper.sections.slice(0, index).reduce((sum, section) => sum + section.questions.length, 0)
  );
}

const LETTERS = "ABCDEFGHIJ";

export function normalizePaper(raw: unknown): Paper | null {
  if (!isObject(raw) || !Array.isArray(raw.sections)) {
    return null;
  }

  const sections = raw.sections
    .filter(isObject)
    .map((section, index): PaperSection => {
      const questions = (Array.isArray(section.questions) ? section.questions : [])
        .map(toQuestion)
        .filter((question): question is PaperQuestion => question !== null);

      return {
        title: firstText(section, ["title", "name", "heading", "section"]) || `Section ${LETTERS[index] ?? index + 1}`,
        instructions: firstText(section, ["instructions", "instruction", "description", "note"]),
        questions
      };
    })
    .filter((section) => section.questions.length > 0);

  if (sections.length === 0) {
    return null;
  }

  const questions = sections.flatMap((section) => section.questions);
  const allMarked = questions.every((question) => question.marks !== null);

  return {
    sections,
    totalQuestions: questions.length,
    totalMarks: allMarked
      ? questions.reduce((sum, question) => sum + (question.marks ?? 0), 0)
      : null,
    hasAnswers: questions.some((question) => question.answer !== null)
  };
}
