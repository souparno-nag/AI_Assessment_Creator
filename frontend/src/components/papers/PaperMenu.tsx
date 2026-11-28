"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { EllipsisVertical } from "lucide-react";
import { useDismiss } from "@/lib/use-dismiss";
import { useAssessmentStore } from "@/store/assessment-store";
import { showToast } from "@/store/toast-store";
import type { AssignmentSummary } from "@/types/assignment";

const itemClass =
  "block w-full rounded-xl px-3 py-2.5 text-left text-sm text-ink hover:bg-violet-faint focus-visible:bg-violet-faint";

export function paperHref(paper: Pick<AssignmentSummary, "id" | "status">) {
  return paper.status === "completed"
    ? `/assignments/${paper.id}`
    : `/assignments/${paper.id}/status`;
}

/** Open, duplicate into a new paper, or remove from this browser's list (with undo). */
export function PaperMenu({ paper }: { paper: AssignmentSummary }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);

  useDismiss(containerRef, open, close, buttonRef);

  useEffect(() => {
    if (open) {
      menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    }
  }, [open]);

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const index = items.indexOf(document.activeElement as HTMLElement);

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      items[(index + step + items.length) % items.length]?.focus();
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  const remove = () => {
    setOpen(false);
    const store = useAssessmentStore.getState();
    const removed = store.removeAssignment(paper.id);

    if (removed) {
      showToast(`Removed ${paper.title}.`, {
        label: "Undo",
        onClick: () => useAssessmentStore.getState().restoreAssignment(removed.item, removed.index)
      });
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More actions for ${paper.title}`}
        onClick={() => setOpen((value) => !value)}
        className="icon-btn"
      >
        <EllipsisVertical className="h-[18px] w-[18px]" aria-hidden="true" />
      </button>
      {open ? (
        <div
          ref={menuRef}
          role="menu"
          aria-label={`Actions for ${paper.title}`}
          onKeyDown={onMenuKeyDown}
          className="absolute right-0 top-[calc(100%+6px)] z-30 grid w-56 rounded-2xl border border-line bg-surface p-1.5 shadow-pop"
        >
          <Link role="menuitem" href={paperHref(paper)} className={itemClass} onClick={close}>
            Open
          </Link>
          <Link
            role="menuitem"
            href={`/assignments/new?from=${encodeURIComponent(paper.id)}`}
            className={itemClass}
            onClick={close}
          >
            Duplicate as a new paper
          </Link>
          <button role="menuitem" type="button" className={`${itemClass} text-bad`} onClick={remove}>
            Remove from list
          </button>
        </div>
      ) : null}
    </div>
  );
}
