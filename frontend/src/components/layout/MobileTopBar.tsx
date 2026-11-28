"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { Avatar } from "@/components/ui/Avatar";
import { SidebarContent } from "./Sidebar";
import { NotificationBell } from "./TopBar";
import { USER } from "./nav";

/** Mobile header (below `lg`) with a slide-over menu that reuses the sidebar. */
export function MobileTopBar() {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };
    const previousOverflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  return (
    <>
      <header className="sticky top-2 z-30 mx-2 mt-2 flex h-14 items-center justify-between rounded-2xl bg-white px-3 shadow-field lg:hidden">
        <Link href="/assignments" aria-label="VedaAI home" className="rounded-lg">
          <Logo variant="dark" />
        </Link>
        <div className="flex items-center gap-2">
          <NotificationBell />
          <Avatar name={USER.name} tone="dark" className="h-9 w-9 text-xs" />
          <button
            type="button"
            aria-label="Open menu"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            onClick={() => setMenuOpen(true)}
            className="grid h-10 w-10 place-items-center rounded-full text-ink transition hover:bg-surface-muted"
          >
            <Menu className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>
      </header>

      {menuOpen ? (
        <div
          id="mobile-menu"
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
          className="fixed inset-0 z-50 lg:hidden"
        >
          <button
            type="button"
            aria-label="Close menu"
            tabIndex={-1}
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 bg-black/40"
          />
          <div className="relative h-full w-[86%] max-w-[320px] p-2">
            <SidebarContent onNavigate={() => setMenuOpen(false)} />
            <button
              type="button"
              aria-label="Close menu"
              autoFocus
              onClick={() => setMenuOpen(false)}
              className="absolute right-5 top-5 grid h-9 w-9 place-items-center rounded-full bg-surface-sunken text-ink"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
