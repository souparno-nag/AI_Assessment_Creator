"use client";

import { formValuesFromSummary } from "@/lib/assignment-form";
import { todayISO } from "@/lib/date";
import { useAssessmentStore, useStoreHydrated } from "@/store/assessment-store";
import { BriefForm } from "./BriefForm";

/** The new-paper form, prefilled from a saved brief when opened with `?from=<id>`. */
export function NewPaper({ fromId }: { fromId?: string }) {
  const hydrated = useStoreHydrated();
  const source = useAssessmentStore((state) =>
    fromId ? state.assignments.find((item) => item.id === fromId) : undefined
  );

  if (fromId && !hydrated) {
    return (
      <div aria-busy="true" className="grid gap-5">
        <span className="sr-only">Loading the brief</span>
        <div className="h-6 w-64 animate-pulse rounded-lg bg-violet-soft" />
        <div className="h-40 animate-pulse rounded-card bg-surface" />
      </div>
    );
  }

  if (!source) {
    return <BriefForm />;
  }

  // The composer itself asks for the notes file again, next to its Attach button.
  const notes = source.dueDate < todayISO() ? ["The old due date has passed, so pick a new one."] : [];

  return (
    <BriefForm
      key={source.id}
      initial={formValuesFromSummary(source)}
      basedOn={{ title: source.title, notes, hadFile: Boolean(source.fileName) }}
    />
  );
}
