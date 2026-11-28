"use client";

import { useEffect } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { useToastStore } from "@/store/toast-store";

const TOAST_MS = 6000;

export function Toaster() {
  const toast = useToastStore((state) => state.toast);
  const dismiss = useToastStore((state) => state.dismiss);

  useEffect(() => {
    if (!toast) {
      return;
    }

    const timer = window.setTimeout(() => dismiss(toast.id), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast, dismiss]);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4"
    >
      {toast ? (
        <div
          role="status"
          className="pointer-events-auto flex max-w-[520px] items-center gap-4 rounded-2xl bg-ink py-3 pl-4 pr-2 text-sm leading-snug text-white shadow-pop"
        >
          <span>{toast.message}</span>
          {toast.action ? (
            "href" in toast.action ? (
              <Link
                href={toast.action.href}
                onClick={() => dismiss(toast.id)}
                className="shrink-0 font-bold underline underline-offset-2"
              >
                {toast.action.label}
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (toast.action && "onClick" in toast.action) {
                    toast.action.onClick();
                  }
                  dismiss(toast.id);
                }}
                className="shrink-0 font-bold underline underline-offset-2"
              >
                {toast.action.label}
              </button>
            )
          ) : null}
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => dismiss(toast.id)}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
