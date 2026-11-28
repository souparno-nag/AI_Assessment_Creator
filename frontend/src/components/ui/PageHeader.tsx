import Link from "next/link";
import { ArrowLeft } from "lucide-react";

type PageHeaderProps = {
  title: string;
  subtitle?: string;
  /** Mobile only: the round back button shown left of the centred title. */
  backHref?: string;
};

/** Desktop: green dot, title and subtitle. Mobile: centred title with an optional back button. */
export function PageHeader({ title, subtitle, backHref }: PageHeaderProps) {
  return (
    <div className="relative flex min-h-10 items-center justify-center gap-3 lg:items-start lg:justify-start">
      {backHref ? (
        <Link
          href={backHref}
          aria-label="Go back"
          className="absolute left-0 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/70 text-ink shadow-field lg:hidden"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </Link>
      ) : null}
      <span
        aria-hidden="true"
        className="mt-1.5 hidden h-3.5 w-3.5 shrink-0 rounded-full bg-success ring-4 ring-success-soft lg:block"
      />
      <div className="px-12 text-center lg:px-0 lg:text-left">
        <h1 className="text-base font-semibold tracking-tight text-ink lg:text-[22px] lg:font-bold">
          {title}
        </h1>
        {subtitle ? <p className="mt-0.5 hidden text-sm text-ink-subtle lg:block">{subtitle}</p> : null}
      </div>
    </div>
  );
}
