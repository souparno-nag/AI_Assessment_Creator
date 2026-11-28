import type { UseFormRegisterReturn } from "react-hook-form";
import { Minus, Plus } from "lucide-react";
import { stepValue, type NumberLimits } from "@/lib/assignment-form";
import { cn } from "@/lib/cn";

type StepperProps = {
  /** Accessible name of the value, e.g. "Number of questions for Short Questions". */
  label: string;
  value: number;
  limits: NumberLimits;
  registration: UseFormRegisterReturn;
  onStep: (next: number) => void;
  invalid?: boolean;
  describedBy?: string;
  className?: string;
};

const buttonClass =
  "grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-muted transition hover:bg-surface-sunken hover:text-ink disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent";

/** − value + pill. The buttons clamp to `limits`; typed values are validated by the schema. */
export function Stepper({
  label,
  value,
  limits,
  registration,
  onStep,
  invalid,
  describedBy,
  className
}: StepperProps) {
  const finite = Number.isFinite(value);

  return (
    <div
      className={cn(
        "flex h-11 items-center justify-between rounded-full border bg-white px-1.5 shadow-field",
        invalid ? "border-danger" : "border-transparent",
        className
      )}
    >
      <button
        type="button"
        aria-label={`Decrease ${label}`}
        disabled={finite && value <= limits.min}
        onClick={() => onStep(stepValue(value, -1, limits))}
        className={buttonClass}
      >
        <Minus className="h-4 w-4" aria-hidden="true" />
      </button>
      <input
        type="number"
        inputMode="numeric"
        step={1}
        min={limits.min}
        max={limits.max}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className="w-10 min-w-0 flex-1 bg-transparent text-center text-[15px] font-medium text-ink"
        {...registration}
      />
      <button
        type="button"
        aria-label={`Increase ${label}`}
        disabled={finite && value >= limits.max}
        onClick={() => onStep(stepValue(value, 1, limits))}
        className={buttonClass}
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
