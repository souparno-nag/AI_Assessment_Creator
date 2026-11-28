"use client";

import { useEffect } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CircleAlert,
  CircleCheck,
  CircleX,
  Clock,
  FileSearch,
  LoaderCircle,
  RotateCcw
} from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { StepProgress } from "@/components/ui/StepProgress";
import { cn } from "@/lib/cn";
import { formatDisplayDate } from "@/lib/date";
import { useAssessmentStore, type CurrentAssignment } from "@/store/assessment-store";

type StateCardProps = {
  icon: React.ReactNode;
  tone: "neutral" | "accent" | "success" | "danger";
  title: string;
  children?: React.ReactNode;
};

const TONES: Record<StateCardProps["tone"], string> = {
  neutral: "bg-surface-sunken text-ink-muted",
  accent: "bg-accent-soft text-accent",
  success: "bg-success-soft text-success",
  danger: "bg-danger-soft text-danger"
};

function StateCard({ icon, tone, title, children }: StateCardProps) {
  return (
    <div className="flex flex-col items-center text-center">
      <span className={cn("grid h-16 w-16 place-items-center rounded-full", TONES[tone])}>{icon}</span>
      <h3 className="mt-4 text-lg font-bold tracking-tight text-ink">{title}</h3>
      {children}
    </div>
  );
}

function StatusBody({
  assignmentId,
  current,
  onRetry
}: {
  assignmentId: string;
  current: CurrentAssignment | null;
  onRetry: () => void;
}) {
  if (current?.notFound) {
    return (
      <StateCard tone="neutral" title="Assignment not found" icon={<FileSearch className="h-7 w-7" aria-hidden="true" />}>
        <p className="mt-2 max-w-sm text-sm text-ink-muted">
          We couldn&apos;t find this assignment. The link may be wrong or the assignment was removed.
        </p>
        <Link href="/assignments" className="btn-dark mt-6 h-11 text-sm">
          Back to Assignments
        </Link>
      </StateCard>
    );
  }

  const status = current?.status ?? null;

  if (!status && current?.loadError) {
    return (
      <StateCard tone="danger" title="Couldn't load the status" icon={<CircleAlert className="h-7 w-7" aria-hidden="true" />}>
        <p className="mt-2 max-w-sm text-sm text-ink-muted">{current.loadError}</p>
        <button type="button" onClick={onRetry} className="btn-dark mt-6 h-11 text-sm">
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Retry
        </button>
      </StateCard>
    );
  }

  switch (status) {
    case "pending":
      return (
        <StateCard tone="neutral" title="Queued…" icon={<Clock className="h-7 w-7" aria-hidden="true" />}>
          <p className="mt-2 max-w-sm text-sm text-ink-muted">
            Your assignment is in the queue. Generation will start in a moment.
          </p>
        </StateCard>
      );
    case "processing": {
      const progress = Math.min(100, Math.max(0, current?.progress ?? 0));

      return (
        <StateCard
          tone="accent"
          title="Generating your question paper…"
          icon={<LoaderCircle className="h-7 w-7 animate-spin" aria-hidden="true" />}
        >
          <div className="mt-5 w-full max-w-md">
            <div
              role="progressbar"
              aria-label="Generation progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              className="h-2.5 w-full overflow-hidden rounded-full bg-surface-sunken"
            >
              <div
                className="relative h-full overflow-hidden rounded-full bg-accent transition-[width] duration-700 ease-out"
                style={{ width: `${Math.max(progress, 6)}%` }}
              >
                <span className="absolute inset-0 animate-shimmer bg-gradient-to-r from-transparent via-white/50 to-transparent" />
              </div>
            </div>
            <p className="mt-2 flex justify-between text-xs text-ink-muted">
              <span>{current?.message || "Working on it"}</span>
              <span className="font-semibold text-ink">{progress}%</span>
            </p>
          </div>
        </StateCard>
      );
    }
    case "completed":
      return (
        <StateCard tone="success" title="Your question paper is ready" icon={<CircleCheck className="h-7 w-7" aria-hidden="true" />}>
          <p className="mt-2 max-w-sm text-sm text-ink-muted">
            Sections, questions, difficulty and marks have been generated.
          </p>
          <Link href={`/assignments/${assignmentId}`} className="btn-dark mt-6 h-11 text-sm">
            View Question Paper
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </StateCard>
      );
    case "failed":
      return (
        <StateCard tone="danger" title="Generation failed" icon={<CircleX className="h-7 w-7" aria-hidden="true" />}>
          <p className="mt-2 max-w-sm break-words text-sm text-ink-muted">
            {current?.error || "Something went wrong while generating the question paper."}
          </p>
          <Link href="/assignments/new" className="btn-dark mt-6 h-11 text-sm">
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Try again
          </Link>
        </StateCard>
      );
    default:
      return (
        <StateCard tone="neutral" title="Connecting…" icon={<LoaderCircle className="h-7 w-7 animate-spin" aria-hidden="true" />}>
          <p className="mt-2 text-sm text-ink-muted">Checking the generation status.</p>
        </StateCard>
      );
  }
}

export function AssignmentStatusView({ assignmentId }: { assignmentId: string }) {
  const watchAssignment = useAssessmentStore((state) => state.watchAssignment);
  const unwatchAssignment = useAssessmentStore((state) => state.unwatchAssignment);
  const refreshStatus = useAssessmentStore((state) => state.refreshStatus);
  const current = useAssessmentStore((state) =>
    state.current?.assignmentId === assignmentId ? state.current : null
  );
  const summary = useAssessmentStore((state) =>
    state.assignments.find((assignment) => assignment.id === assignmentId)
  );

  useEffect(() => {
    void watchAssignment(assignmentId);
    return () => unwatchAssignment();
  }, [assignmentId, watchAssignment, unwatchAssignment]);

  return (
    <div>
      <PageHeader
        title="Create Assignment"
        subtitle="Generating a question paper for your students"
        backHref="/assignments"
      />
      <div className="mx-auto mt-5 w-full max-w-[808px] lg:mt-10">
        <StepProgress current={2} />
        <section
          aria-labelledby="status-heading"
          className="mt-6 rounded-card border border-white/80 bg-gradient-to-b from-[#F8F8F8] to-[#EAEAEA] p-5 shadow-card sm:p-8 lg:mt-10"
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">Assignment</p>
          <h2 id="status-heading" className="mt-1 break-words text-xl font-bold tracking-tight text-ink sm:text-2xl">
            {summary?.title ?? "Your assignment"}
          </h2>
          {summary ? (
            <p className="mt-1 text-sm text-ink-muted">
              {summary.subject} · {summary.class} · Due {formatDisplayDate(summary.dueDate)}
            </p>
          ) : null}
          <div aria-live="polite" className="mt-6 rounded-[20px] bg-white px-4 py-8 shadow-field sm:px-8 sm:py-10">
            <StatusBody
              assignmentId={assignmentId}
              current={current}
              onRetry={() => void refreshStatus(assignmentId)}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
