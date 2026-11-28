"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatRelativeTime } from "@/lib/date";
import { useDismiss } from "@/lib/use-dismiss";
import { useAssessmentStore, useStoreHydrated } from "@/store/assessment-store";
import type { PaperNotification } from "@/types/assignment";

const notificationText = (item: PaperNotification) =>
  item.kind === "completed" ? `${item.title} is ready` : `${item.title} couldn't be written`;

const notificationHref = (item: PaperNotification) =>
  item.kind === "completed"
    ? `/assignments/${item.assignmentId}`
    : `/assignments/${item.assignmentId}/status`;

/** Lists papers that finished or failed; each entry opens the paper. */
export function NotificationBell() {
  const hydrated = useStoreHydrated();
  const stored = useAssessmentStore((state) => state.notifications);
  const markRead = useAssessmentStore((state) => state.markNotificationRead);
  const markAllRead = useAssessmentStore((state) => state.markAllNotificationsRead);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);

  useDismiss(containerRef, open, close, buttonRef);

  const notifications = hydrated ? stored : [];
  const unread = notifications.filter((item) => item.unread).length;

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls="notifications"
        aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
        onClick={() => setOpen((value) => !value)}
        className="relative grid h-11 w-11 place-items-center rounded-full border border-line bg-surface text-ink transition-colors hover:border-violet"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unread ? (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-spark px-1 text-[11px] font-extrabold text-white"
          >
            {unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          id="notifications"
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 top-[calc(100%+8px)] z-40 w-[min(340px,calc(100vw-24px))] rounded-2xl border border-line bg-surface p-1.5 shadow-pop"
        >
          <div className="flex items-center justify-between gap-3 px-3 py-2">
            <h2 className="text-[15px] font-bold">Notifications</h2>
            {unread ? (
              <button
                type="button"
                onClick={markAllRead}
                className="text-[13px] text-muted underline underline-offset-2 hover:text-ink"
              >
                Mark all as read
              </button>
            ) : null}
          </div>
          {notifications.length ? (
            <ul className="grid">
              {notifications.map((item) => (
                <li key={item.id}>
                  <Link
                    href={notificationHref(item)}
                    onClick={() => {
                      markRead(item.id);
                      setOpen(false);
                    }}
                    className="grid grid-cols-[10px_minmax(0,1fr)] gap-2.5 rounded-xl px-3 py-2.5 hover:bg-violet-faint"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-1.5 h-2 w-2 rounded-full",
                        item.kind === "completed" ? "bg-ok" : "bg-bad"
                      )}
                    />
                    <span>
                      <span className={cn("block text-sm leading-snug", item.unread && "font-bold")}>
                        {notificationText(item)}
                        {item.unread ? <span className="sr-only"> (new)</span> : null}
                      </span>
                      <span className="mt-0.5 block text-[12.5px] text-muted">
                        {formatRelativeTime(item.at)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 pb-3 text-sm leading-relaxed text-muted">
              Nothing yet. Papers that finish or fail show up here.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
