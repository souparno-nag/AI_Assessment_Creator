import type { Metadata } from "next";
import Link from "next/link";
import { FileText } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "Question Paper" };

/** Placeholder: the question paper view, PDF download and Regenerate are Task 5. */
export default async function AssignmentOutputPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <div>
      <PageHeader
        title="Question Paper"
        subtitle="Your generated question paper"
        backHref={`/assignments/${id}/status`}
      />
      <section className="mx-auto mt-6 flex w-full max-w-[808px] flex-col items-center rounded-card bg-white px-6 py-12 text-center shadow-card lg:mt-10">
        <span className="grid h-16 w-16 place-items-center rounded-full bg-accent-soft text-accent">
          <FileText className="h-7 w-7" aria-hidden="true" />
        </span>
        <h2 className="mt-4 text-lg font-bold tracking-tight text-ink">The paper view is on its way</h2>
        <p className="mt-2 max-w-md text-sm text-ink-muted">
          The question paper has been generated and saved. Its formatted view and PDF download are
          coming next.
        </p>
        <Link href="/assignments" className="btn-light mt-6 h-11 text-sm">
          Back to Assignments
        </Link>
      </section>
    </div>
  );
}
