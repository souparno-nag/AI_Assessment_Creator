"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { cn } from "@/lib/cn";
import { useAssessmentStore, useStoreHydrated } from "@/store/assessment-store";
import type { AssignmentSummary } from "@/types/assignment";
import { PaperRow } from "./PaperRow";

type Filter = "all" | "writing" | "completed" | "failed";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "writing", label: "Writing" },
  { value: "completed", label: "Ready" },
  { value: "failed", label: "Failed" }
];

const matchesFilter = (paper: AssignmentSummary, filter: Filter) =>
  filter === "all" ||
  (filter === "writing" ? paper.status === "pending" || paper.status === "processing" : paper.status === filter);

export function PapersView() {
  const hydrated = useStoreHydrated();
  const papers = useAssessmentStore((state) => state.assignments);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  if (!hydrated) {
    return (
      <div aria-busy="true" className="grid gap-4">
        <span className="sr-only">Loading papers</span>
        <div className="h-12 w-48 animate-pulse rounded-xl bg-violet-soft" />
        <div className="h-48 animate-pulse rounded-card bg-surface" />
      </div>
    );
  }

  if (papers.length === 0) {
    return (
      <section className="grid justify-items-start gap-5 py-6 sm:py-10">
        <p aria-hidden="true" className="font-display text-[27px] leading-[1.5] text-[#B9B6CB] sm:text-[40px] sm:leading-[1.45]">
          Write a <span className="inline-block w-[4.2em] border-b-2 border-dashed border-[#C9C5DD]" /> paper for{" "}
          <span className="inline-block w-[3.4em] border-b-2 border-dashed border-[#C9C5DD]" />.
        </p>
        <h1 className="text-[17px] text-muted">No papers yet. They show up here once you send a brief.</h1>
        <Link href="/assignments/new" className="btn-primary">
          Start a paper
        </Link>
      </section>
    );
  }

  const term = query.trim().toLowerCase();
  const visible = papers.filter(
    (paper) =>
      matchesFilter(paper, filter) &&
      (!term || [paper.title, paper.subject, paper.class].some((value) => value.toLowerCase().includes(term)))
  );

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3.5">
        <h1 className="font-display text-[32px] font-bold leading-tight tracking-tight sm:text-[40px]">Papers</h1>
        <Link href="/assignments/new" className="btn-primary">
          <Plus className="h-4 w-4" aria-hidden="true" />
          New paper
        </Link>
      </div>
      <p className="-mt-2 text-[17px] text-muted">Briefs you&apos;ve sent and the papers Prashna wrote.</p>

      <div className="flex flex-wrap items-center gap-2.5">
        <label className="flex h-11 min-w-0 flex-[1_1_240px] items-center gap-2 rounded-full border border-line bg-surface px-4 text-muted focus-within:border-violet focus-within:ring-4 focus-within:ring-violet-soft">
          <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search papers"
            aria-label="Search papers"
            className="min-w-0 flex-1 bg-transparent text-ink placeholder:text-muted focus:outline-none"
          />
        </label>
        <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1.5">
          {FILTERS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={filter === option.value}
              onClick={() => setFilter(option.value)}
              className={cn(
                "h-9 rounded-full border px-3.5 text-[14.5px] font-semibold transition-colors",
                filter === option.value
                  ? "border-ink bg-ink text-white"
                  : "border-line bg-surface text-muted hover:text-ink"
              )}
            >
              {option.label} {papers.filter((paper) => matchesFilter(paper, option.value)).length}
            </button>
          ))}
        </div>
      </div>

      {visible.length ? (
        <ul aria-label="Papers" className="card px-2 py-1">
          {visible.map((paper) => (
            <PaperRow key={paper.id} paper={paper} />
          ))}
        </ul>
      ) : (
        <div className="flex flex-wrap items-center gap-3 px-1 py-4 text-muted">
          <p>No papers match. Try another search or filter.</p>
          <button
            type="button"
            className="font-semibold text-violet underline underline-offset-4"
            onClick={() => {
              setQuery("");
              setFilter("all");
            }}
          >
            Show all papers
          </button>
        </div>
      )}
    </div>
  );
}
