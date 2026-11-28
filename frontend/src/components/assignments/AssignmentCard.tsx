import Link from "next/link";
import { EllipsisVertical } from "lucide-react";
import { formatDisplayDate } from "@/lib/date";
import type { AssignmentSummary } from "@/types/assignment";
import { StatusBadge } from "./StatusBadge";

export function AssignmentCard({ assignment }: { assignment: AssignmentSummary }) {
  return (
    <article className="relative flex min-h-[150px] flex-col justify-between rounded-[24px] bg-white p-5 shadow-card transition hover:-translate-y-0.5 hover:shadow-lg focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent sm:min-h-[190px] sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words text-lg font-bold leading-tight tracking-tight text-ink sm:text-2xl">
            <Link
              href={`/assignments/${assignment.id}/status`}
              className="outline-none after:absolute after:inset-0 after:rounded-[24px]"
            >
              {assignment.title}
            </Link>
          </h2>
          <div className="mt-2">
            <StatusBadge status={assignment.status} />
          </div>
        </div>
        {/* The card menu is visual only for now. */}
        <EllipsisVertical className="h-5 w-5 shrink-0 text-ink-subtle" aria-hidden="true" />
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted sm:justify-between sm:text-[15px]">
        <p>
          <span className="font-semibold text-ink">Assigned on</span> : {formatDisplayDate(assignment.createdAt)}
        </p>
        <p>
          <span className="font-semibold text-ink">Due</span> : {formatDisplayDate(assignment.dueDate)}
        </p>
      </div>
    </article>
  );
}
