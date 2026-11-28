"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { NotificationBell } from "./NotificationBell";

const linkClass =
  "inline-flex h-10 items-center rounded-full px-3 text-[15px] font-semibold transition-colors sm:px-4";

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
            New paper
          </Link>
        </nav>
        <div className="ml-auto">
          <NotificationBell />
        </div>
      </div>
    </header>
  );
}
