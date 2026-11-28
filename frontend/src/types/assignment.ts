export type AssignmentStatus = "pending" | "processing" | "completed" | "failed";

export type QuestionTypeInput = {
  type: string;
  count: number;
  marksPer: number;
};

/** A Zod issue as returned by the backend in `400` responses. */
export type ApiIssue = {
  path: (string | number)[];
  message: string;
  code?: string;
};

export type CreateAssignmentResponse = {
  assignmentId: string;
  jobId: string;
};

export type AssignmentStatusResponse = {
  assignmentId: string;
  status: AssignmentStatus;
  progress: number;
  message: string;
  error: string;
};

export type AssignmentOutputResponse = {
  assignmentId: string;
  status: AssignmentStatus;
  generatedPaper: unknown;
};

export type JobCompletedEvent = {
  assignmentId: string;
  output: unknown;
};

export type JobFailedEvent = {
  assignmentId: string;
  error: string;
};

/** What the assignments list keeps (and persists) for each created assignment. */
export type AssignmentSummary = {
  id: string;
  title: string;
  subject: string;
  class: string;
  /** `YYYY-MM-DD` */
  dueDate: string;
  /** ISO timestamp */
  createdAt: string;
  status: AssignmentStatus;
};
