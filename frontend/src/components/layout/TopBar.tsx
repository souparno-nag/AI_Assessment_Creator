"use client";

import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, Bell, ChevronDown, LayoutGrid } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { USER } from "./nav";

export function NotificationBell() {
  return (
    <span className="relative grid h-10 w-10 place-items-center rounded-full bg-surface-sunken text-ink">
      <Bell className="h-5 w-5" aria-hidden="true" />
      <span
        aria-hidden="true"
        className="absolute right-2 top-2 h-2 w-2 rounded-full bg-accent ring-2 ring-white"
      />
      <span className="sr-only">Notifications</span>
    </span>
  );
}

/** Desktop top bar: back arrow, breadcrumb, bell and (static) profile. */
export function TopBar() {
  const pathname = usePathname();
  const router = useRouter();
  const isRoot = pathname === "/assignments";

  return (
    <header className="flex h-16 items-center justify-between gap-4 rounded-panel bg-white/80 px-3 shadow-field backdrop-blur">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          aria-label="Go back"
          onClick={() => (isRoot ? router.back() : router.push("/assignments"))}
          className="grid h-10 w-10 place-items-center rounded-full bg-white text-ink shadow-field transition hover:bg-surface-muted"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <LayoutGrid className="h-5 w-5 shrink-0 text-ink-subtle" aria-hidden="true" />
        <span className="truncate text-[15px] font-medium text-ink-subtle">Assignment</span>
      </div>

      <div className="flex items-center gap-3">
        <NotificationBell />
        <div className="flex items-center gap-2 rounded-full bg-white py-1 pl-1 pr-3">
          <Avatar name={USER.name} className="h-9 w-9 text-xs" />
          <span className="text-[15px] font-semibold text-ink">{USER.name}</span>
          <ChevronDown className="h-4 w-4 text-ink-muted" aria-hidden="true" />
        </div>
      </div>
    </header>
  );
}
