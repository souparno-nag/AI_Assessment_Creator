"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { CURRENT_USER } from "@/lib/current-user";
import { NotificationBell } from "./NotificationBell";

const linkClass =
  "inline-flex h-10 items-center whitespace-nowrap rounded-full px-3 text-[15px] font-semibold transition-colors sm:px-4";

export function TopBar() {
  const pathname = usePathname();
  const onNew = pathname === "/assignments/new";
  const onPapers = !onNew && pathname.startsWith("/assignments");

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface">
      <div className="mx-auto flex h-16 max-w-[1120px] items-center gap-1.5 px-3 sm:gap-4 sm:px-7">
        <Link
          href="/assignments"
          aria-label="Prashna, all papers"
          className="mr-1 inline-flex items-center gap-1 rounded-lg px-1 font-display text-[22px] font-extrabold tracking-tight sm:text-[25px]"
        >
          Prashna
          <span aria-hidden="true" className="mt-2 h-2 w-2 rounded-full bg-spark" />
        </Link>
        <nav aria-label="Main" className="flex gap-1">
          <Link
            href="/assignments"
            aria-current={onPapers ? "page" : undefined}
            className={cn(linkClass, onPapers ? "bg-violet-soft text-ink" : "text-muted hover:text-ink")}
          >
            Papers
          </Link>
          <Link
            href="/assignments/new"
            aria-current={onNew ? "page" : undefined}
            className={cn(linkClass, onNew ? "bg-violet-soft text-ink" : "text-muted hover:text-ink")}
          >
            {/* "New" on phones, so the bar fits beside the teacher; the link is still "New paper". */}
            <span>
              New <span className="sr-only sm:not-sr-only">paper</span>
            </span>
          </Link>
        </nav>
        <div className="ml-auto flex items-center gap-1.5 sm:gap-3">
          <NotificationBell />
          {/* A mock teacher until there is sign-in; there is nothing to do with it yet, so no menu. */}
          <div role="img" aria-label={`Signed in as ${CURRENT_USER.name}`} className="flex items-center gap-2">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-violet-soft text-[13px] font-bold text-violet sm:h-9 sm:w-9">
              {CURRENT_USER.initials}
            </span>
            <span className="hidden whitespace-nowrap text-[15px] font-semibold sm:inline">{CURRENT_USER.name}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
