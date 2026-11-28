import { toISODate } from "@/lib/date";
import type { AssignmentSummary } from "@/types/assignment";

export const daysFromToday = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toISODate(date);
};

export function makeSummary(overrides: Partial<AssignmentSummary> = {}): AssignmentSummary {
  return {
    id: "a1",
    title: "Electricity and circuits",
    topic: "Electricity and circuits",
    subject: "Science",
    class: "Grade 8",
    dueDate: daysFromToday(7),
    createdAt: "2030-01-01T09:00:00.000Z",
    status: "pending",
    questionTypes: [
      { type: "Multiple Choice Questions", count: 10, marksPer: 1 },
      { type: "Short Questions", count: 5, marksPer: 2 }
    ],
    instructions: "",
    fileName: null,
    ...overrides
  };
}
