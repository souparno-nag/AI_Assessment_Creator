import type {
  ApiIssue,
  AssignmentOutputResponse,
  AssignmentStatusResponse,
  CreateAssignmentResponse,
  RegenerateAssignmentResponse
} from "@/types/assignment";

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/+$/, "");

export const NETWORK_ERROR_MESSAGE =
  "Could not reach the server. Check your connection and try again.";
export const SERVER_ERROR_MESSAGE =
  "The server couldn't take the brief just now. Try again in a moment.";

/** A message for a failed request, worded for the person using the app. */
export function describeApiError(error: unknown) {
  if (!(error instanceof ApiError)) {
    return SERVER_ERROR_MESSAGE;
  }

  if (error.isNetworkError) {
    return NETWORK_ERROR_MESSAGE;
  }

  return error.status >= 500 ? SERVER_ERROR_MESSAGE : error.message;
}

/**
 * Thrown for every failed request. `status` is the HTTP status, or `0` when the request
 * never reached the server. `issues` carries the backend's Zod issues for `400` responses.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly issues: ApiIssue[];

  constructor(status: number, message: string, issues: ApiIssue[] = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.issues = issues;
  }

  get isNetworkError() {
    return this.status === 0;
  }
}

type ErrorBody = {
  error?: unknown;
  issues?: unknown;
};

function isApiIssue(value: unknown): value is ApiIssue {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as ApiIssue).path) &&
    typeof (value as ApiIssue).message === "string"
  );
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`${API_URL}${path}`, init);
  } catch {
    throw new ApiError(0, NETWORK_ERROR_MESSAGE);
  }

  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const { error, issues } = (body ?? {}) as ErrorBody;
    throw new ApiError(
      response.status,
      typeof error === "string" && error ? error : `Request failed (${response.status})`,
      Array.isArray(issues) ? issues.filter(isApiIssue) : []
    );
  }

  return body as T;
}

export function createAssignment(formData: FormData) {
  return request<CreateAssignmentResponse>("/api/assignments", {
    method: "POST",
    body: formData
  });
}

/** Writes the same paper again, from the brief and reference text the server kept. */
export function regenerateAssignment(id: string) {
  return request<RegenerateAssignmentResponse>(
    `/api/assignments/${encodeURIComponent(id)}/regenerate`,
    { method: "POST" }
  );
}

export function getAssignmentStatus(id: string) {
  return request<AssignmentStatusResponse>(
    `/api/assignments/${encodeURIComponent(id)}/status`,
    { cache: "no-store" }
  );
}

export function getAssignmentOutput(id: string) {
  return request<AssignmentOutputResponse>(
    `/api/assignments/${encodeURIComponent(id)}/output`,
    { cache: "no-store" }
  );
}
