import { z } from "zod";

const questionTypeSchema = z.object({
  type: z.string().trim().min(1),
  count: z.coerce.number().int().positive(),
  marksPer: z.coerce.number().nonnegative()
});

const formSchema = z.object({
  title: z.string().trim().optional(),
  subject: z.string().trim().min(1),
  class: z.string().trim().min(1),
  dueDate: z.coerce.date(),
  questionTypes: z.preprocess((value) => {
    if (typeof value !== "string") {
      return value;
    }

    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }, z.array(questionTypeSchema).min(1)),
  additionalInstructions: z.string().trim().optional().default("")
});

export type AssignmentFormInput = z.infer<typeof formSchema>;

export function parseAssignmentForm(body: unknown): AssignmentFormInput {
  return formSchema.parse(body);
}
