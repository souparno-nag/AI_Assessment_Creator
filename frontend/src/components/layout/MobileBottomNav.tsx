"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { MOBILE_NAV, isActivePath } from "./nav";

const itemClass =
  "flex h-14 w-full flex-col items-center justify-center gap-1 rounded-2xl text-[11px] font-medium transition-colors";

export function MobileBottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 lg:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-4 gap-1 rounded-[22px] bg-[#1C1C1C] p-1.5 shadow-pill">
        {MOBILE_NAV.map(({ label, icon: Icon, href }) => {
          const active = isActivePath(pathname, href);

          return (
            <li key={label}>
              {href ? (
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(itemClass, active ? "text-white" : "text-white/45 hover:text-white/80")}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {label}
                </Link>
              ) : (
                <button
                  type="button"
                  aria-disabled="true"
                  title="Coming soon"
                  className={cn(itemClass, "cursor-default text-white/45")}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {label}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
