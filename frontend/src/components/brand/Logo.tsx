import { useId } from "react";
import { cn } from "@/lib/cn";

type LogoMarkProps = {
  className?: string;
  /** `gradient` matches the desktop sidebar, `dark` the mobile header. */
  variant?: "gradient" | "dark";
};

export function LogoMark({ className, variant = "gradient" }: LogoMarkProps) {
  const gradientId = useId();

  return (
    <svg viewBox="0 0 40 40" className={cn("shrink-0", className)} aria-hidden="true">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F2902A" />
          <stop offset="0.5" stopColor="#D24A1F" />
          <stop offset="1" stopColor="#8C1B2C" />
        </linearGradient>
      </defs>
      <rect
        width="40"
        height="40"
        rx="10"
        fill={variant === "dark" ? "#1C1C1C" : `url(#${gradientId})`}
      />
      <path d="M9 10.5h7.2l3.8 11 3.8-11H31l-7.4 19h-7.2z" fill="#fff" />
    </svg>
  );
}

export function Logo({ className, variant }: LogoMarkProps) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark
        variant={variant}
        className={variant === "dark" ? "h-8 w-8" : "h-10 w-10 drop-shadow-md"}
      />
      <span
        className={cn(
          "font-bold tracking-tight text-ink",
          variant === "dark" ? "text-lg" : "text-[26px]"
        )}
      >
        VedaAI
      </span>
    </span>
  );
}
