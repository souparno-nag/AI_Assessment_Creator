"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Settings, Sparkles } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/lib/cn";
import { useAssessmentStore, useStoreHydrated } from "@/store/assessment-store";
import { SCHOOL, SIDEBAR_NAV, isActivePath } from "./nav";

const itemClass =
  "flex h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] transition-colors";

type SidebarContentProps = {
  /** Called after a link is followed (closes the mobile drawer). */
  onNavigate?: () => void;
  className?: string;
};

export function SidebarContent({ onNavigate, className }: SidebarContentProps) {
  const pathname = usePathname();
  const hydrated = useStoreHydrated();
  const assignmentCount = useAssessmentStore((state) => state.assignments.length);

  return (
    <div
      className={cn(
        "flex h-full flex-col overflow-y-auto rounded-panel bg-surface p-5 shadow-sidebar",
        className
      )}
    >
      <Link href="/assignments" onClick={onNavigate} className="self-start rounded-lg" aria-label="VedaAI home">
        <Logo />
      </Link>

      <Link
        href="/assignments/new"
        onClick={onNavigate}
        className="mt-10 flex h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#474747] to-[#1E1E1E] text-[15px] font-medium text-white shadow-pill ring-[3px] ring-accent-ring transition hover:from-[#3a3a3a] hover:to-[#141414]"
      >
        <Sparkles className="h-4 w-4" aria-hidden="true" />
        Create Assignment
      </Link>

      <nav aria-label="Main navigation" className="mt-10">
        <ul className="space-y-1.5">
          {SIDEBAR_NAV.map(({ label, icon: Icon, href }) => {
            const active = isActivePath(pathname, href);
            const content = (
              <>
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="flex-1 truncate">{label}</span>
                {href === "/assignments" && hydrated && assignmentCount > 0 ? (
                  <span className="grid h-6 min-w-[28px] place-items-center rounded-full bg-accent px-2 text-xs font-semibold text-white">
                    {assignmentCount}
                    <span className="sr-only"> assignments</span>
                  </span>
                ) : null}
              </>
            );

            return (
              <li key={label}>
                {href ? (
                  <Link
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      itemClass,
                      active
                        ? "bg-surface-sunken font-medium text-ink"
                        : "text-ink-muted hover:bg-surface-muted hover:text-ink"
                    )}
                  >
                    {content}
                  </Link>
                ) : (
                  <button
                    type="button"
                    aria-disabled="true"
                    title="Coming soon"
                    className={cn(itemClass, "cursor-default text-ink-muted")}
                  >
                    {content}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="mt-auto space-y-3 pt-8">
        <button
          type="button"
          aria-disabled="true"
          title="Coming soon"
          className={cn(itemClass, "cursor-default text-ink-muted")}
        >
          <Settings className="h-5 w-5" aria-hidden="true" />
          Settings
        </button>
        <div className="flex items-center gap-3 rounded-2xl bg-surface-sunken p-3">
          <Avatar name={SCHOOL.name} className="h-12 w-12 text-sm" />
          <div className="min-w-0">
            <p className="truncate text-[15px] font-bold text-ink">{SCHOOL.name}</p>
            <p className="truncate text-sm text-ink-muted">{SCHOOL.city}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
