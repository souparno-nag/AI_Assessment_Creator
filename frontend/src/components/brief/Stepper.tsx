import type { UseFormRegisterReturn } from "react-hook-form";
import { Minus, Plus } from "lucide-react";
import { stepValue, type NumberLimits } from "@/lib/assignment-form";
import { cn } from "@/lib/cn";

type StepperProps = {
  /** Accessible name of the value, e.g. "number of short-answer questions". */
  label: string;
  value: number;
  limits: NumberLimits;
  registration: UseFormRegisterReturn;
  onStep: (next: number) => void;
  invalid?: boolean;
  describedBy?: string;
};

const buttonClass =
  "grid h-8 w-8 place-items-center rounded-full transition-colors hover:bg-violet/15 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent";

/** − value + pill. The buttons clamp to `limits`; typed values are checked by the schema. */
export function Stepper({ label, value, limits, registration, onStep, invalid, describedBy }: StepperProps) {
  const finite = Number.isFinite(value);

  return (
    <span
      className={cn(
        "inline-flex h-10 shrink-0 items-center rounded-full bg-violet-soft px-1 text-violet",
        invalid && "ring-2 ring-bad"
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
        className="w-[3ch] bg-transparent text-center text-[18px] font-extrabold text-violet"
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
    </span>
  );
}
