"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, CircleAlert, FileSearch, LoaderCircle, Paperclip, RotateCcw, Sparkles, X } from "lucide-react";
import { calculateTotals, classPhrase, describeQuestionMix, plural } from "@/lib/assignment-form";
import { cn } from "@/lib/cn";
import { formatDate, formatTime } from "@/lib/date";
import { describeJobError } from "@/lib/job-errors";
import { useRegenerate } from "@/lib/use-regenerate";
import { useAssessmentStore, useStoreHydrated, type CurrentAssignment } from "@/store/assessment-store";
import type { AssignmentSummary } from "@/types/assignment";

type StepState = "done" | "now" | "fail" | "todo";

/** While a paper is queued or writing, re-check its status this often. The socket reports
 *  each stage as it happens; this covers a dropped connection or a missed event. */
export const STATUS_POLL_MS = 2000;

/** The student lines on the finished paper (see PaperView). */
const STUDENT_FIELDS = ["Name", "Roll number", "Section"];
/** Widths of the question placeholders, so the skeleton reads as lines of text. */
const QUESTION_WIDTHS = [72, 58, 66, 48, 62];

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

/** A determinate bar for `value` (0–100), or an indeterminate one when `value` is null. */
function ProgressBar({ label, value }: { label: string; value: number | null }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value ?? undefined}
      className="relative mt-2.5 h-2 max-w-[360px] overflow-hidden rounded bg-violet-soft"
    >
      {value === null ? (
        // With reduced motion the track stays empty; the line under it says what's happening.
        <div className="absolute inset-y-0 left-0 w-2/5 animate-indeterminate rounded bg-gradient-to-r from-violet to-spark motion-reduce:hidden" />
      ) : (
        <div
          className="h-full rounded bg-gradient-to-r from-violet to-spark transition-[width] duration-700 ease-out motion-reduce:transition-none"
          style={{ width: `${Math.max(value, 4)}%` }}
        />
      )}
    </div>
  );
}

/** The shape of the finished paper while it is being written: title, student lines,
 *  and one section per kind of question in the brief. */
function PaperSkeleton({ paper }: { paper: AssignmentSummary | undefined }) {
  const sections = (paper?.questionTypes.length ? paper.questionTypes.map((row) => row.count) : [3, 2])
    .slice(0, 4)
    .map((count) => Math.min(Math.max(count, 1), 3));

  return (
    <div aria-hidden="true" data-testid="paper-skeleton" className="animate-pulse">
      <div className="grid gap-2.5 border-b border-line pb-[18px]">
        <div className="h-7 w-3/4 max-w-[420px] rounded-lg bg-violet-soft sm:h-8" />
        <div className="h-4 w-1/2 max-w-[280px] rounded bg-violet-soft" />
      </div>
      <div className="mt-[18px] flex flex-wrap gap-x-[26px] gap-y-3 text-[15px] text-muted">
        {STUDENT_FIELDS.map((label) => (
          <span key={label} className="inline-flex items-end gap-2">
            {label}
            <span className="inline-block h-5 w-[130px] border-b-[1.5px] border-[#C9C5DD] sm:w-[150px]" />
          </span>
        ))}
      </div>
      {sections.map((count, sectionIndex) => (
        <div key={sectionIndex} className="mt-7">
          <div className="h-6 w-40 rounded-lg bg-violet-soft" />
          <div className="mt-2 h-4 w-56 max-w-full rounded bg-violet-soft" />
          <div className="mt-4 grid gap-3.5">
            {Array.from({ length: count }, (_, questionIndex) => (
              <div key={questionIndex} className="flex items-center gap-2.5">
                <span className="h-4 w-4 shrink-0 rounded bg-violet-soft" />
                <span
                  className="h-4 min-w-0 rounded bg-violet-soft"
                  style={{ width: `${QUESTION_WIDTHS[(sectionIndex * 3 + questionIndex) % QUESTION_WIDTHS.length]}%` }}
                />
                <span className="ml-auto hidden h-5 w-[72px] shrink-0 rounded-full bg-violet-soft sm:block" />
                {/* The marks sit at the right edge, as on the paper (the difficulty pill takes the gap from sm up). */}
                <span className="ml-auto h-4 w-12 shrink-0 rounded bg-violet-soft sm:ml-0" />
              </div>
            ))}
          </div>
        </div>
      ))}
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
      body:
        status === "pending" ? (
          <>
            <ProgressBar label="Waiting in the queue" value={null} />
            <p className="mt-1.5 text-[13.5px] text-muted">Writing starts in a moment.</p>
          </>
        ) : null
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
  const percent = Math.min(Math.max(Math.round(progress), 0), 100);

  steps.push({
    label: "Writing questions",
    state: status === "processing" ? "now" : status === "completed" ? "done" : "todo",
    time: status === "completed" ? paper?.finishedAt : undefined,
    body:
      status === "processing" ? (
        <>
          <ProgressBar label="Writing progress" value={percent} />
          <p className="mt-1.5 flex max-w-[360px] items-start justify-between gap-3 text-[13.5px] text-muted">
            <span className="min-w-0">
              {retrying ? `${retrying.reason} ` : null}
              {message || "Drafting the questions."}
            </span>
            <span className="shrink-0 whitespace-nowrap">{percent}% done</span>
          </p>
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
        // One background class per state: `bg-surface` comes after `bg-bad` in the CSS, so a shared
        // base fill would leave the failed dot white (and its white × invisible).
        "relative z-[1] grid h-[26px] w-[26px] place-items-center rounded-full border-2",
        state === "done" && "border-violet bg-violet text-white",
        state === "now" && "border-spark bg-surface",
        state === "fail" && "border-bad bg-bad text-white",
        state === "todo" && "border-line bg-surface"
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
  const router = useRouter();
  const hydrated = useStoreHydrated();
  const watchAssignment = useAssessmentStore((state) => state.watchAssignment);
  const unwatchAssignment = useAssessmentStore((state) => state.unwatchAssignment);
  const refreshStatus = useAssessmentStore((state) => state.refreshStatus);
  const current = useAssessmentStore((state) =>
    state.current?.assignmentId === assignmentId ? state.current : null
  );
  const paper = useAssessmentStore((state) => state.assignments.find((item) => item.id === assignmentId));
  const { regenerate, pendingId } = useRegenerate();
  const retrying = pendingId === assignmentId;

  useEffect(() => {
    void watchAssignment(assignmentId);
    return () => unwatchAssignment();
  }, [assignmentId, watchAssignment, unwatchAssignment]);

  const liveStatus = current?.status ?? null;
  const inFlight = liveStatus === "pending" || liveStatus === "processing";

  // However the paper finishes (socket event, a poll, or it was done before the page opened),
  // land on it. `replace`, so Back doesn't return to a finished progress page. Once per run:
  // a regenerate puts the paper back in the queue, which clears the guard.
  const redirectedFor = useRef<string | null>(null);

  useEffect(() => {
    if (liveStatus !== "completed") {
      if (liveStatus) {
        redirectedFor.current = null;
      }
      return;
    }

    if (redirectedFor.current === assignmentId) {
      return;
    }

    redirectedFor.current = assignmentId;
    router.replace(`/assignments/${assignmentId}`);
  }, [assignmentId, liveStatus, router]);

  // The REST fallback: polls while the paper is queued or writing, and only while the tab is
  // visible. Socket events and polls both go through setCurrentStatus, so they can't disagree.
  useEffect(() => {
    if (!inFlight) {
      return;
    }

    let timer: number | undefined;
    let checking = false;

    const check = () => {
      if (checking) {
        return;
      }

      checking = true;
      void refreshStatus(assignmentId).finally(() => {
        checking = false;
      });
    };
    const start = () => {
      if (timer === undefined) {
        timer = window.setInterval(check, STATUS_POLL_MS);
      }
    };
    const stop = () => {
      window.clearInterval(timer);
      timer = undefined;
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        stop();
        return;
      }

      // Back on the tab: catch up at once, then keep polling.
      check();
      start();
    };

    if (document.visibilityState !== "hidden") {
      start();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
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
      // The redirect effect is already on its way to the paper.
      actions = (
        <p className="flex items-center gap-2 text-[14.5px] text-muted">
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
          Opening the paper…
        </p>
      );
    } else if (status === "failed") {
      // The server keeps the brief, so Try again works on the same paper even without it here.
      actions = (
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            className="btn-primary"
            disabled={retrying}
            onClick={() => void regenerate(assignmentId, { navigate: false })}
          >
            {retrying ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            Try again
          </button>
          {paper ? (
            <Link href={`/assignments/new?from=${encodeURIComponent(assignmentId)}`} className="btn-ghost">
              Edit brief
            </Link>
          ) : (
            <Link href="/assignments/new" className="btn-ghost">
              Start a new paper
            </Link>
          )}
        </div>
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
        {inFlight ? (
          <div className="card px-4 py-6 sm:col-start-2 sm:px-12 sm:py-10">
            <p className="mb-6 flex items-start gap-2 font-semibold text-violet">
              <Sparkles className="mt-1 h-4 w-4 shrink-0 text-spark" aria-hidden="true" />
              Your question paper is being generated by AI…
            </p>
            <PaperSkeleton paper={hydrated ? paper : undefined} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
