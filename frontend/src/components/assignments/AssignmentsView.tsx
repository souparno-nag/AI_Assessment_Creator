"use client";

import { useState } from "react";
import Link from "next/link";
import { Funnel, Plus, Search } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAssessmentStore, useStoreHydrated } from "@/store/assessment-store";
import { AssignmentCard } from "./AssignmentCard";
import { EmptyState } from "./EmptyState";

export function AssignmentsView() {
  const hydrated = useStoreHydrated();
  const assignments = useAssessmentStore((state) => state.assignments);
  const [query, setQuery] = useState("");

  if (!hydrated) {
    return (
      <div aria-busy="true" className="grid gap-3 pt-24 md:grid-cols-2 lg:gap-4">
        <span className="sr-only">Loading assignments…</span>
        {[0, 1].map((key) => (
          <div key={key} className="h-[150px] animate-pulse rounded-[24px] bg-white/60 sm:h-[190px]" />
        ))}
      </div>
    );
  }

  if (assignments.length === 0) {
    return <EmptyState />;
  }

  const normalized = query.trim().toLowerCase();
  const visible = normalized
    ? assignments.filter((item) =>
        [item.title, item.subject, item.class].some((value) => value.toLowerCase().includes(normalized))
      )
    : assignments;

  return (
    <div className="pb-20">
      <PageHeader title="Assignments" subtitle="Manage and create assignments for your classes." />

      <div className="mt-5 flex items-center justify-between gap-3 rounded-[20px] bg-white p-2.5 pl-4 shadow-field">
        {/* Filtering is visual only for now. */}
        <span className="flex shrink-0 items-center gap-2 text-sm font-medium text-ink-subtle">
          <Funnel className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Filter By</span>
          <span className="sm:hidden">Filter</span>
        </span>
        <div className="relative w-full max-w-[380px]">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search Assignment"
            aria-label="Search assignments"
            className="h-10 w-full rounded-full border border-line bg-white pl-10 pr-4 text-sm text-ink placeholder:text-ink-subtle"
          />
        </div>
      </div>

      {visible.length > 0 ? (
        <ul className="mt-4 grid gap-3 md:grid-cols-2 lg:gap-4" aria-label="Assignments">
          {visible.map((assignment) => (
            <li key={assignment.id}>
              <AssignmentCard assignment={assignment} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-10 text-center text-sm text-ink-muted">No assignments match “{query}”.</p>
      )}

      <Link
        href="/assignments/new"
        className="btn-dark fixed bottom-6 left-[calc(50%+158px)] z-20 hidden h-12 -translate-x-1/2 px-6 text-[15px] lg:inline-flex"
      >
        <Plus className="h-5 w-5" aria-hidden="true" />
        Create Assignment
      </Link>
      <Link
        href="/assignments/new"
        aria-label="Create Assignment"
        className="fixed bottom-28 right-5 z-20 grid h-12 w-12 place-items-center rounded-full bg-white text-accent shadow-pill lg:hidden"
      >
        <Plus className="h-6 w-6" aria-hidden="true" />
      </Link>
    </div>
  );
}
