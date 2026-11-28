import { UnrecoverableError } from "bullmq";
import { env } from "../env.js";
import type { Assignment } from "../models/Assignment.js";

export type GeneratedPaper = {
  studentInfoFields: Array<{ label: string; type: string }>;
  sections: Array<{
    title: string;
    instructions?: string;
    questions: Array<{
      prompt: string;
      type: string;
      marks: number;
      difficulty: "easy" | "medium" | "hard";
      /** The model answer for the teacher's answer key. Older papers have none. */
      answer?: string;
    }>;
  }>;
};

/** OpenRouter answers that a retry can't fix: bad request, key, credit or model. */
export const NON_RETRYABLE_STATUSES = new Set([400, 401, 402, 403, 404]);

const MAX_REASON_LENGTH = 300;

type OpenRouterErrorBody = {
  error?: { message?: unknown; metadata?: { raw?: unknown; provider_name?: unknown } };
};

/** OpenRouter's explanation of a failed request, kept short and on one line. */
export function openRouterReason(body: unknown): string {
  const error = (body as OpenRouterErrorBody | null)?.error;
  const message = typeof error?.message === "string" ? error.message : "";
  const raw = typeof error?.metadata?.raw === "string" ? error.metadata.raw : "";
  // "Provider returned error" says nothing; the provider's own text ("... is temporarily
  // rate-limited upstream") says what happened.
  const reason = raw && (!message || /provider returned error/i.test(message)) ? raw : message || raw;
  const oneLine = reason.replace(/\s+/g, " ").trim();

  return oneLine.length > MAX_REASON_LENGTH ? `${oneLine.slice(0, MAX_REASON_LENGTH - 1)}…` : oneLine;
}

export function buildGenerationPrompt(
  assignment: Assignment,
  extractedText: string
) {
  return [
    "Create a teacher-ready question paper as strict JSON only.",
    "The JSON must have studentInfoFields and sections. Each question needs prompt, type, marks, difficulty, and answer.",
    "The answer is a string for the teacher's answer key: for multiple choice, the correct option's letter and text (for example \"(b) Copper\"); for numericals, the final value with its working; otherwise a short model answer or the key points.",
    // The title is the teacher's topic, or "Subject, Class" when they gave none.
    `Title: ${assignment.title}`,
    `Subject: ${assignment.subject}`,
    `Class: ${assignment.class}`,
    "Every question must be about the title's topic, within the subject, and suited to the class.",
    `Due date: ${assignment.dueDate.toISOString()}`,
    `Question types: ${JSON.stringify(assignment.questionTypes)}`,
    `Additional instructions: ${assignment.additionalInstructions || "None"}`,
    `Reference material: ${extractedText || "None provided"}`
  ].join("\n");
}

export function parseGeneratedPaperResponse(content: string): GeneratedPaper {
  const trimmed = content.trim();
  const jsonText =
    trimmed.startsWith("{") && trimmed.endsWith("}")
      ? trimmed
      : trimmed.match(/\{[\s\S]*\}/)?.[0];

  if (!jsonText) {
    throw new Error("LLM response did not contain JSON");
  }

  let parsed: GeneratedPaper;

  try {
    parsed = JSON.parse(jsonText) as GeneratedPaper;
  } catch (error) {
    throw new Error(
      `The model's answer was not valid JSON (${error instanceof Error ? error.message : String(error)})`
    );
  }

  if (!Array.isArray(parsed.sections)) {
    throw new Error("Generated paper is missing sections");
  }

  return parsed;
}

export function createFallbackPaper(assignment: Assignment): GeneratedPaper {
  return {
    studentInfoFields: [
      { label: "Name", type: "text" },
      { label: "Roll Number", type: "text" },
      { label: "Class", type: "text" }
    ],
    sections: assignment.questionTypes.map((questionType, index) => ({
      title: `Section ${String.fromCharCode(65 + index)}: ${questionType.type}`,
      instructions: `Answer all ${questionType.count} questions.`,
      questions: Array.from({ length: questionType.count }, (_, questionIndex) => ({
        prompt: `Write a ${questionType.type.toLowerCase()} answer for ${assignment.subject} topic ${questionIndex + 1}.`,
        type: questionType.type,
        marks: questionType.marksPer,
        difficulty:
          questionIndex % 3 === 0
            ? "easy"
            : questionIndex % 3 === 1
              ? "medium"
              : "hard",
        answer: `Sample answer: the key points of ${assignment.subject} topic ${questionIndex + 1}.`
      }))
    }))
  };
}

export type GenerationHooks = {
  /** Called once the model has answered, just before its answer is parsed. */
  onAnswered?: () => Promise<void> | void;
};

export async function generatePaperWithLlm(
  assignment: Assignment,
  extractedText: string,
  hooks: GenerationHooks = {}
) {
  if (!env.openrouter.apiKey) {
    return createFallbackPaper(assignment);
  }

  let response: Response;

  try {
    response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.openrouter.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: env.openrouter.model,
        messages: [
          {
            role: "system",
            content:
              "You generate assessment papers. Return valid JSON only, without markdown."
          },
          {
            role: "user",
            content: buildGenerationPrompt(assignment, extractedText)
          }
        ],
        response_format: { type: "json_object" }
      })
    });
  } catch (error) {
    // Network failures are worth retrying, so this stays a plain Error.
    const code = (error as { cause?: { code?: unknown } }).cause?.code;
    throw new Error(`Could not reach OpenRouter${typeof code === "string" ? ` (${code})` : ""}`);
  }

  if (!response.ok) {
    const reason = openRouterReason(await response.json().catch(() => null));
    const message = `OpenRouter request failed with ${response.status}${reason ? `: ${reason}` : ""}`;
    // A bad request, key, credit balance or model name fails the same way every time.
    throw NON_RETRYABLE_STATUSES.has(response.status)
      ? new UnrecoverableError(message)
      : new Error(message);
  }

  const body = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = body.choices?.[0]?.message?.content;

  if (!content) {
    throw new Error("OpenRouter response was empty");
  }

  await hooks.onAnswered?.();
  return parseGeneratedPaperResponse(content);
}
