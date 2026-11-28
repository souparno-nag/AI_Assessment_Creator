"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Check, CircleAlert, FileSearch, LoaderCircle, Paperclip, RotateCcw, X } from "lucide-react";
import { calculateTotals, classPhrase, describeQuestionMix, plural } from "@/lib/assignment-form";
import { cn } from "@/lib/cn";
import { formatDate, formatTime } from "@/lib/date";
import { describeJobError } from "@/lib/job-errors";
import { useResubmit } from "@/lib/use-resubmit";
import { useAssessmentStore, useStoreHydrated, type CurrentAssignment } from "@/store/assessment-store";
import type { AssignmentSummary } from "@/types/assignment";

type StepState = "done" | "now" | "fail" | "todo";

/** While a paper is queued or writing, re-check its status this often (the socket only
 *  announces the end, so this shows retries and the start of writing). */
export const STATUS_POLL_MS = 8000;

type Step = {
  label: string;
  state: StepState;
  time?: string;
  body?: React.ReactNode;
};

function briefSentence(paper: AssignmentSummary) {
  return `Write a ${paper.subject} paper${paper.topic ? ` on ${paper.topic}` : ""} for ${classPhrase(paper.class)}, due by ${formatDate(paper.dueDate)}.`;
}

function BriefBubble({ paper }: { paper: AssignmentSummary }) {
  const { totalQuestions, totalMarks } = calculateTotals(paper.questionTypes);

  return (
    <div className="grid max-w-[min(560px,92%)] gap-1.5 justify-self-end rounded-[22px_22px_6px_22px] bg-violet-soft px-[18px] py-4">
      <p className="font-display text-xl leading-snug">{briefSentence(paper)}</p>
      <p className="text-[14.5px] text-muted">
        {describeQuestionMix(paper.questionTypes)}. {totalQuestions} {plural(totalQuestions, "question", "questions")},{" "}
        {totalMarks} {plural(totalMarks, "mark", "marks")}.
      </p>
      {paper.instructions ? <p className="text-[14.5px] text-muted">&ldquo;{paper.instructions}&rdquo;</p> : null}
      {paper.fileName ? (
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-violet">
          <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
          {paper.fileName}
        </span>
      ) : null}
    </div>
  );
}

function stepsFor(current: CurrentAssignment, paper: AssignmentSummary | undefined): Step[] {
  const { status, progress, message, error } = current;
  const steps: Step[] = [
    { label: "Brief received", state: "done", time: paper?.createdAt },
    {
      label: "In the queue",
      state: status === "pending" ? "now" : "done",
      time: paper?.startedAt,
      body: status === "pending" ? <p className="mt-1 text-[14.5px] text-muted">Writing starts in a moment.</p> : null
    }
  ];

  if (status === "failed") {
    const failure = describeJobError(error || paper?.error);
    steps.push({
      label: "Writing stopped",
      state: "fail",
      time: paper?.finishedAt,
      body: (
        <>
          <p className="mt-1 text-[14.5px] font-semibold text-bad">
            {failure.reason} {failure.advice}
          </p>
          {failure.detail ? <p className="mt-1 break-words text-[13px] text-muted">Details: {failure.detail}</p> : null}
        </>
      )
    });
    return steps;
  }

  // Between attempts the worker keeps the paper "writing" and reports why the last try failed.
  const retrying = status === "processing" && error ? describeJobError(error) : null;

  steps.push({
    label: "Writing questions",
    state: status === "processing" ? "now" : status === "completed" ? "done" : "todo",
    time: status === "completed" ? paper?.finishedAt : undefined,
    body:
      status === "processing" ? (
        <>
          <p className="mt-1 text-[14.5px] text-muted">
            {retrying ? `${retrying.reason} ` : null}
            {message || "Drafting the questions."}
          </p>
          <div
            role="progressbar"
            aria-label="Writing progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="mt-2.5 h-2 max-w-[360px] overflow-hidden rounded bg-violet-soft"
          >
            <div
              className="h-full rounded bg-gradient-to-r from-violet to-spark transition-[width] duration-700"
              style={{ width: `${Math.max(progress, 4)}%` }}
            />
          </div>
          <p className="mt-1 text-[13px] text-muted">{progress}% done</p>
        </>
      ) : null
  });
  steps.push({ label: "Paper ready", state: status === "completed" ? "done" : "todo" });

  return steps;
}

function StepDot({ state }: { state: StepState }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative z-[1] grid h-[26px] w-[26px] place-items-center rounded-full border-2 bg-surface",
        state === "done" && "border-violet bg-violet text-white",
        state === "now" && "border-spark",
        state === "fail" && "border-bad bg-bad text-white",
        state === "todo" && "border-line"
      )}
    >
      {state === "done" ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}
      {state === "fail" ? <X className="h-3.5 w-3.5" strokeWidth={3} /> : null}
      {state === "now" ? <span className="h-2.5 w-2.5 animate-pulse-dot rounded-full bg-spark" /> : null}
    </span>
  );
}

const STATE_TEXT: Record<StepState, string> = { done: "done", now: "in progress", fail: "failed", todo: "not started" };

export function RunView({ assignmentId }: { assignmentId: string }) {
  const hydrated = useStoreHydrated();
  const watchAssignment = useAssessmentStore((state) => state.watchAssignment);
  const unwatchAssignment = useAssessmentStore((state) => state.unwatchAssignment);
  const refreshStatus = useAssessmentStore((state) => state.refreshStatus);
  const current = useAssessmentStore((state) =>
    state.current?.assignmentId === assignmentId ? state.current : null
  );
  const paper = useAssessmentStore((state) => state.assignments.find((item) => item.id === assignmentId));
  const { resubmit, pendingId } = useResubmit();
  const resubmitting = pendingId === assignmentId;

  useEffect(() => {
    void watchAssignment(assignmentId);
    return () => unwatchAssignment();
  }, [assignmentId, watchAssignment, unwatchAssignment]);

  const liveStatus = current?.status ?? null;
  const inFlight = liveStatus === "pending" || liveStatus === "processing";

  useEffect(() => {
    if (!inFlight) {
      return;
    }

    const timer = window.setInterval(() => void refreshStatus(assignmentId), STATUS_POLL_MS);
    return () => window.clearInterval(timer);
  }, [assignmentId, inFlight, refreshStatus]);

  const title = paper?.title ?? "This paper";

  if (current?.notFound) {
    return (
      <section className="card grid justify-items-start gap-3 px-6 py-8">
        <FileSearch className="h-8 w-8 text-muted" aria-hidden="true" />
        <h1 className="font-display text-[26px] font-bold">Paper not found</h1>
        <p className="max-w-[52ch] text-muted">
          The server has no paper at this address. The link may be wrong, or the paper was removed.
        </p>
        <Link href="/assignments" className="btn-primary mt-2">
          Back to papers
        </Link>
      </section>
    );
  }

  const status = current?.status ?? null;
  let body: React.ReactNode;
  let actions: React.ReactNode = null;

  if (!current || (!status && !current.loadError)) {
    body = (
      <p className="flex items-center gap-2.5 text-muted">
        <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden="true" />
        Checking on the paper…
      </p>
    );
  } else if (!status && current.loadError) {
    body = (
      <div className="grid justify-items-start gap-2">
        <p className="flex items-center gap-2 font-semibold text-bad">
          <CircleAlert className="h-5 w-5" aria-hidden="true" />
          Couldn&apos;t check on the paper.
        </p>
        <p className="text-[14.5px] text-muted">{current.loadError}</p>
        <button type="button" className="btn-ghost mt-1" onClick={() => void refreshStatus(assignmentId)}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Check again
        </button>
      </div>
    );
  } else {
    const steps = stepsFor(current, paper);
    body = (
      <ol className="grid">
        {steps.map((step, index) => (
          <li
            key={step.label}
            className={cn(
              "relative grid grid-cols-[26px_minmax(0,1fr)_auto] gap-3 pb-[18px] last:pb-0",
              // Only steps with a following step get a connector line (a bare `before:` class
              // would add an empty ::before to the last step and push it out of its grid).
              index < steps.length - 1 &&
                cn(
                  "before:absolute before:bottom-0 before:left-3 before:top-6 before:w-0.5 before:content-['']",
                  step.state === "done" ? "before:bg-violet" : "before:bg-line"
                )
            )}
          >
            <StepDot state={step.state} />
            <div className="min-w-0">
              <p className={cn("font-bold", step.state === "todo" && "font-medium text-muted")}>
                {step.label}
                <span className="sr-only">, {STATE_TEXT[step.state]}</span>
              </p>
              {step.body}
            </div>
            <span className="whitespace-nowrap text-[13.5px] text-muted">
              {step.time && step.state !== "todo" ? formatTime(step.time) : ""}
            </span>
          </li>
        ))}
      </ol>
    );

    if (status === "completed") {
      actions = (
        <div className="flex flex-wrap gap-2.5">
          <Link href={`/assignments/${assignmentId}`} className="btn-primary">
            Open paper
          </Link>
          {paper ? (
            <button type="button" className="btn-ghost" disabled={resubmitting} onClick={() => void resubmit(assignmentId)}>
              {resubmitting ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              Write another version
            </button>
          ) : null}
        </div>
      );
    } else if (status === "failed") {
      actions = paper ? (
        <div className="flex flex-wrap gap-2.5">
          <button type="button" className="btn-primary" disabled={resubmitting} onClick={() => void resubmit(assignmentId)}>
            {resubmitting ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            Try again
          </button>
          <Link href={`/assignments/new?from=${encodeURIComponent(assignmentId)}`} className="btn-ghost">
            Edit brief
          </Link>
        </div>
      ) : (
        <Link href="/assignments/new" className="btn-primary justify-self-start">
          Start a new paper
        </Link>
      );
    } else {
      actions = <p className="text-sm text-muted">You can leave this page. The bell tells you when it&apos;s done.</p>;
    }
  }

  return (
    <div className="grid gap-5">
      <h1 className="sr-only">Progress: {title}</h1>
      {hydrated && paper ? <BriefBubble paper={paper} /> : null}
      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-[36px_minmax(0,1fr)]">
        <span aria-hidden="true" className="hidden h-9 w-9 place-items-center rounded-full bg-ink sm:grid">
          <span className="h-2.5 w-2.5 rounded-full bg-spark" />
        </span>
        <section aria-label="Progress" aria-live="polite" className="card grid gap-4 px-5 py-5 sm:px-6">
          {body}
          {actions}
        </section>
      </div>
    </div>
  );
}
