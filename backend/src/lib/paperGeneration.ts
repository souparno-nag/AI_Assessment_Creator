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
    }>;
  }>;
};

/** OpenRouter answers that a retry can't fix: bad request, key, credit or model. */
export const NON_RETRYABLE_STATUSES = new Set([400, 401, 402, 403, 404]);

export function buildGenerationPrompt(
  assignment: Assignment,
  extractedText: string
) {
  return [
    "Create a teacher-ready question paper as strict JSON only.",
    "The JSON must have studentInfoFields and sections. Each question needs prompt, type, marks, and difficulty.",
    `Subject: ${assignment.subject}`,
    `Class: ${assignment.class}`,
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

  const parsed = JSON.parse(jsonText) as GeneratedPaper;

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
              : "hard"
      }))
    }))
  };
}

export async function generatePaperWithLlm(
  assignment: Assignment,
  extractedText: string
) {
  if (!env.openrouter.apiKey) {
    return createFallbackPaper(assignment);
  }

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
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

  if (!response.ok) {
    const message = `OpenRouter request failed with ${response.status}`;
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

  return parseGeneratedPaperResponse(content);
}
