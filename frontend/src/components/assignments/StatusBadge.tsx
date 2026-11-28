import { cn } from "@/lib/cn";
import type { AssignmentStatus } from "@/types/assignment";

const STYLES: Record<AssignmentStatus, { label: string; className: string }> = {
  pending: { label: "Queued", className: "bg-surface-sunken text-ink-muted" },
  processing: { label: "Generating", className: "bg-accent-soft text-accent" },
  completed: { label: "Ready", className: "bg-success-soft text-[#2B8A49]" },
  failed: { label: "Failed", className: "bg-danger-soft text-danger" }
};

export function StatusBadge({ status }: { status: AssignmentStatus }) {
  const { label, className } = STYLES[status];

  return (
    <span className={cn("inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium", className)}>
      {label}
    </span>
  );
}
