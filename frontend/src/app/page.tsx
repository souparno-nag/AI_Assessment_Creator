"use client";

import { useAssessmentStore } from "@/store/assessment-store";

export default function Home() {
  const currentAssignmentId = useAssessmentStore((state) => state.currentAssignmentId);

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-6 px-6 py-10">
      <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-sm font-medium uppercase tracking-wide text-slate-500">
          AI Assessment Creator
        </p>
        <h1 className="mt-3 text-3xl font-semibold text-slate-950">
          Assignment creation workspace
        </h1>
        <p className="mt-3 max-w-2xl text-slate-600">
          The frontend shell is ready for the assignment form, realtime generation
          status, and structured question paper output.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-slate-950">Current job</h2>
        <p className="mt-2 text-sm text-slate-600">
          {currentAssignmentId ?? "No assignment has been created yet."}
        </p>
      </section>
    </main>
  );
}
