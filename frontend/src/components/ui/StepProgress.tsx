import { cn } from "@/lib/cn";

const STEPS = ["Assignment details", "Question paper generation"] as const;

type StepProgressProps = {
  /** 1 = details, 2 = generation */
  current: 1 | 2;
  className?: string;
};

export function StepProgress({ current, className }: StepProgressProps) {
  return (
    <ol aria-label="Progress" className={cn("grid grid-cols-2 gap-2", className)}>
      {STEPS.map((label, index) => {
        const step = index + 1;
        const reached = step <= current;

        return (
          <li key={label} aria-current={step === current ? "step" : undefined}>
            <span
              aria-hidden="true"
              className={cn(
                "block h-1 rounded-full transition-colors duration-500",
                reached ? "bg-ink-muted" : "bg-line-strong"
              )}
            />
            <span className="sr-only">
              Step {step} of {STEPS.length}: {label}
              {step === current ? " (current)" : step < current ? " (done)" : ""}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
