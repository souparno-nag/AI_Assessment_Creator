import type { AssignmentStatus } from "@/types/assignment";

/** Decorative status mark; the status itself is always given in text next to it. */
export function StatusGlyph({ status }: { status: AssignmentStatus }) {
  if (status === "completed") {
    return (
      <svg viewBox="0 0 30 30" className="h-[30px] w-[30px]" aria-hidden="true">
        <circle cx="15" cy="15" r="14" fill="#5442C0" />
        <path d="M9 15.5l4 4 8-9" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  if (status === "failed") {
    return (
      <svg viewBox="0 0 30 30" className="h-[30px] w-[30px]" aria-hidden="true">
        <circle cx="15" cy="15" r="13" fill="none" stroke="#B42318" strokeWidth="2.4" />
        <path d="M15 9v7M15 20.5v.1" stroke="#B42318" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
    );
  }

  if (status === "processing") {
    return (
      <svg viewBox="0 0 30 30" className="h-[30px] w-[30px] animate-spin [animation-duration:1.1s]" aria-hidden="true">
        <circle cx="15" cy="15" r="12" fill="none" stroke="#ECE9FB" strokeWidth="3" />
        <path d="M15 3a12 12 0 0 1 12 12" fill="none" stroke="#FF5701" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 30 30" className="h-[30px] w-[30px]" aria-hidden="true">
      <circle cx="15" cy="15" r="12" fill="none" stroke="#9A97B0" strokeWidth="2.4" strokeDasharray="3 4" />
    </svg>
  );
}

export const STATUS_LABELS: Record<AssignmentStatus, string> = {
  pending: "Queued",
  processing: "Writing",
  completed: "Ready",
  failed: "Failed"
};
