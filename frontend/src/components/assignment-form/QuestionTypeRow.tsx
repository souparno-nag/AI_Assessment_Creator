import type { UseFormReturn } from "react-hook-form";
import { ChevronDown, X } from "lucide-react";
import {
  MARKS_LIMITS,
  QUESTION_COUNT_LIMITS,
  QUESTION_TYPE_OPTIONS,
  type AssignmentFormValues,
  type QuestionTypeRow as QuestionTypeRowValue
} from "@/lib/assignment-form";
import { FieldError } from "@/components/ui/FieldError";
import { Stepper } from "./Stepper";

type QuestionTypeRowProps = {
  index: number;
  form: UseFormReturn<AssignmentFormValues>;
  row: QuestionTypeRowValue | undefined;
  /** Types picked in other rows (disabled in this row's dropdown). */
  takenTypes: Set<string>;
  canRemove: boolean;
  onRemove: () => void;
};

/** Shared grid template: type | remove | questions | marks (one row from `md`). */
export const QUESTION_ROW_GRID = "md:grid-cols-[minmax(0,1fr)_36px_112px_112px]";

export function QuestionTypeRow({
  index,
  form,
  row,
  takenTypes,
  canRemove,
  onRemove
}: QuestionTypeRowProps) {
  const {
    register,
    setValue,
    formState: { errors }
  } = form;
  const rowErrors = errors.questionTypes?.[index];
  const message =
    rowErrors?.type?.message ?? rowErrors?.count?.message ?? rowErrors?.marksPer?.message;
  const errorId = `question-type-${index}-error`;
  const typeLabel = row?.type ?? `row ${index + 1}`;

  return (
    <li className="rounded-[20px] bg-white p-3 shadow-field md:rounded-none md:bg-transparent md:p-0 md:shadow-none">
      <div className={`grid gap-3 md:items-center ${QUESTION_ROW_GRID}`}>
        <div className="flex items-center gap-2 md:contents">
          <div className="relative min-w-0 flex-1">
            <select
              aria-label={`Question type ${index + 1}`}
              aria-invalid={rowErrors?.type ? true : undefined}
              aria-describedby={errorId}
              className="h-11 w-full appearance-none truncate rounded-full border border-transparent bg-white pl-3 pr-8 text-sm font-medium md:pl-4 md:pr-10 text-ink aria-[invalid=true]:border-danger md:text-[15px] md:shadow-field"
              {...register(`questionTypes.${index}.type`)}
            >
              {QUESTION_TYPE_OPTIONS.map((option) => (
                <option key={option} value={option} disabled={takenTypes.has(option)}>
                  {option}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink md:right-4"
              aria-hidden="true"
            />
          </div>
          <button
            type="button"
            aria-label={`Remove ${typeLabel}`}
            disabled={!canRemove}
            onClick={onRemove}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 rounded-2xl bg-surface-muted p-3 md:contents">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-center text-xs font-medium text-ink-muted md:hidden" aria-hidden="true">
              No. of Questions
            </span>
            <Stepper
              label={`Number of questions for ${typeLabel}`}
              value={row?.count ?? Number.NaN}
              limits={QUESTION_COUNT_LIMITS}
              registration={register(`questionTypes.${index}.count`, { valueAsNumber: true })}
              onStep={(next) =>
                setValue(`questionTypes.${index}.count`, next, {
                  shouldDirty: true,
                  shouldValidate: true
                })
              }
              invalid={Boolean(rowErrors?.count)}
              describedBy={errorId}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-center text-xs font-medium text-ink-muted md:hidden" aria-hidden="true">
              Marks
            </span>
            <Stepper
              label={`Marks per question for ${typeLabel}`}
              value={row?.marksPer ?? Number.NaN}
              limits={MARKS_LIMITS}
              registration={register(`questionTypes.${index}.marksPer`, { valueAsNumber: true })}
              onStep={(next) =>
                setValue(`questionTypes.${index}.marksPer`, next, {
                  shouldDirty: true,
                  shouldValidate: true
                })
              }
              invalid={Boolean(rowErrors?.marksPer)}
              describedBy={errorId}
            />
          </div>
        </div>
      </div>
      <FieldError id={errorId} message={message} className="px-1" />
    </li>
  );
}
