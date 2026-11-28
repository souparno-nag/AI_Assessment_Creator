"use client";

import Link from "next/link";
import { LoaderCircle } from "lucide-react";
import { calculateTotals, classPhrase, plural } from "@/lib/assignment-form";
import { formatSent, formatShortDate } from "@/lib/date";
import { useRegenerate } from "@/lib/use-regenerate";
import type { AssignmentSummary } from "@/types/assignment";
import { PaperMenu, paperHref } from "./PaperMenu";
import { STATUS_LABELS, StatusGlyph } from "./StatusGlyph";

export function PaperRow({ paper }: { paper: AssignmentSummary }) {
  const { regenerate, pendingId } = useRegenerate();
  const { totalQuestions, totalMarks } = calculateTotals(paper.questionTypes);
  const retrying = pendingId === paper.id;

  return (
    <li className="grid grid-cols-[30px_minmax(0,1fr)] items-center gap-x-3.5 gap-y-2.5 border-t border-line px-2.5 py-4 first:border-t-0 sm:grid-cols-[34px_minmax(0,1fr)_auto]">
      <StatusGlyph status={paper.status} />
      <div className="min-w-0">
        <Link
          href={paperHref(paper)}
          className="break-words text-lg font-bold leading-snug hover:underline hover:underline-offset-4"
        >
          {paper.title}
        </Link>
        <p className="mt-0.5 text-[14.5px] text-muted">
          <span className="sr-only">{STATUS_LABELS[paper.status]}. </span>
          {paper.subject}, {classPhrase(paper.class)}. {totalQuestions} {plural(totalQuestions, "question", "questions")},{" "}
          {totalMarks} {plural(totalMarks, "mark", "marks")}. Due {formatShortDate(paper.dueDate)}.{" "}
          {formatSent(paper.createdAt)}.
        </p>
      </div>
      <div className="col-start-2 flex items-center gap-1.5 sm:col-start-3">
        {paper.status === "completed" ? (
          <Link href={paperHref(paper)} className="btn-ghost" aria-label={`Open ${paper.title}`}>
            Open
          </Link>
        ) : paper.status === "failed" ? (
          <button
            type="button"
            className="btn-ghost"
            disabled={retrying}
            onClick={() => void regenerate(paper.id)}
            aria-label={`Try ${paper.title} again`}
          >
            {retrying ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            Try again
          </button>
        ) : (
          <Link href={paperHref(paper)} className="btn-ghost" aria-label={`Progress of ${paper.title}`}>
            Progress
          </Link>
        )}
        <PaperMenu paper={paper} />
      </div>
    </li>
  );
}
