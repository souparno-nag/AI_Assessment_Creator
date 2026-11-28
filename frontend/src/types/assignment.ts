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

/** A new run of the same paper: same id, new job. */
export type RegenerateAssignmentResponse = {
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

/** The worker reached a stage, or is waiting to retry (then `error` says why). */
export type JobProgressEvent = {
  assignmentId: string;
  status: AssignmentStatus;
  progress: number;
  message: string;
  error: string;
};

/**
 * What the browser keeps for each paper. The backend has no list endpoint yet, so the
 * brief is stored too: Duplicate and Edit brief are built from it. Regenerate isn't: the
 * server keeps the brief.
 */
export type AssignmentSummary = {
  id: string;
  /** Display title: the topic, or "Subject, Class" when there is none. */
  title: string;
  topic: string;
  subject: string;
  class: string;
  /** `YYYY-MM-DD` */
  dueDate: string;
  /** ISO timestamp */
  createdAt: string;
  status: AssignmentStatus;
  questionTypes: QuestionTypeInput[];
  instructions: string;
  /** Name of the attached file. The file itself is not kept in the browser. */
  fileName: string | null;
  /** The teacher's time allowed for this paper, in minutes. Unset means the default from its marks. */
  durationMinutes?: number;
  /** The job id of the paper's latest run. Regenerate starts a new run on the same paper. */
  runId?: string;
  /** First time the browser saw the job writing. */
  startedAt?: string;
  /** First time the browser saw the job finish or fail. */
  finishedAt?: string;
  error?: string;
};

export type PaperNotification = {
  /**
   * `<assignmentId>:<runId>:<kind>`, so each run's outcome is announced once. Papers stored
   * before runs were tracked use `<assignmentId>:<kind>`.
   */
  id: string;
  assignmentId: string;
  kind: "completed" | "failed";
  title: string;
  /** ISO timestamp */
  at: string;
  unread: boolean;
};
