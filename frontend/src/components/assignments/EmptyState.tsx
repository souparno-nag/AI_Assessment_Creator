import Link from "next/link";
import { Plus } from "lucide-react";
import { EmptyIllustration } from "./EmptyIllustration";

export function EmptyState() {
  return (
    <div className="flex min-h-[calc(100vh-14rem)] flex-col items-center justify-center px-2 text-center lg:min-h-[calc(100vh-9rem)]">
      <EmptyIllustration className="w-[230px] sm:w-[300px]" />
      <h1 className="mt-6 text-lg font-bold tracking-tight text-ink sm:text-xl">No assignments yet</h1>
      <p className="mt-2 max-w-[560px] text-sm leading-relaxed text-ink-muted sm:text-base">
        Create your first assignment to start collecting and grading student submissions. You can set
        up rubrics, define marking criteria, and let AI assist with grading.
      </p>
      <Link href="/assignments/new" className="btn-dark mt-6 h-12 px-6 text-[15px]">
        <Plus className="h-5 w-5" aria-hidden="true" />
        Create Your First Assignment
      </Link>
    </div>
  );
}
