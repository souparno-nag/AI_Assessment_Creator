import type { UseFormReturn } from "react-hook-form";
import { ChevronDown, X } from "lucide-react";
import {
  MARKS_LIMITS,
  QUESTION_COUNT_LIMITS,
  QUESTION_TYPE_OPTIONS,
  plural,
  questionNoun,
  type AssignmentFormValues,
  type QuestionTypeRow
} from "@/lib/assignment-form";
import { Stepper } from "./Stepper";

type QuestionSentenceProps = {
  index: number;
  form: UseFormReturn<AssignmentFormValues>;
  row: QuestionTypeRow | undefined;
  /** Kinds picked in other rows (disabled in this row's dropdown). */
  takenTypes: Set<string>;
  canRemove: boolean;
  onRemove: () => void;
};

const finiteOr = (value: unknown, fallback: number) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
};

/** One section of the paper as a sentence: "[5] short-answer questions worth [2] marks each". */
export function QuestionSentence({ index, form, row, takenTypes, canRemove, onRemove }: QuestionSentenceProps) {
  const {
    register,
    setValue,
    formState: { errors }
  } = form;
  const rowErrors = errors.questionTypes?.[index];
  const message = rowErrors?.type?.message ?? rowErrors?.count?.message ?? rowErrors?.marksPer?.message;
  const errorId = `question-${index}-error`;
  const type = row?.type ?? QUESTION_TYPE_OPTIONS[0];
  const count = finiteOr(row?.count, Number.NaN);
  const marks = finiteOr(row?.marksPer, Number.NaN);
  const subtotal = (Number.isFinite(count) ? count : 0) * (Number.isFinite(marks) ? marks : 0);

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b border-line pt-3 text-base sm:grid-cols-[minmax(0,auto)_auto_1fr_auto] sm:text-lg">
      <span className="col-start-1 row-start-1 flex min-w-0 flex-wrap items-center gap-2.5 sm:flex-nowrap">
        <Stepper
          label={`number of ${questionNoun(type, 2)}`}
          value={count}
          limits={QUESTION_COUNT_LIMITS}
          registration={register(`questionTypes.${index}.count`, { valueAsNumber: true })}
          onStep={(next) =>
            setValue(`questionTypes.${index}.count`, next, { shouldDirty: true, shouldValidate: true })
          }
          invalid={Boolean(rowErrors?.count)}
          describedBy={errorId}
        />
        <span className="relative inline-flex min-w-0 items-center">
          <select
            aria-label={`Kind of question ${index + 1}`}
            aria-invalid={rowErrors?.type ? true : undefined}
            aria-describedby={errorId}
            className="min-w-0 max-w-full appearance-none truncate rounded-t-md border-b-2 border-dashed border-violet/50 bg-transparent py-1.5 pl-1 pr-7 font-semibold text-violet focus:border-solid focus:bg-violet-soft aria-[invalid=true]:border-bad"
            {...register(`questionTypes.${index}.type`)}
          >
            {QUESTION_TYPE_OPTIONS.map((option) => (
              <option key={option} value={option} disabled={takenTypes.has(option)}>
                {questionNoun(option, Number.isFinite(count) ? count : 2)}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-1 h-4 w-4 text-violet" aria-hidden="true" />
        </span>
      </span>

      <span className="col-span-2 flex flex-wrap items-center gap-2.5 sm:col-span-1 sm:col-start-2 sm:row-start-1 sm:flex-nowrap">
        <span className="text-muted">worth</span>
        <Stepper
          label={`marks for each ${questionNoun(type, 1)}`}
          value={marks}
          limits={MARKS_LIMITS}
          registration={register(`questionTypes.${index}.marksPer`, { valueAsNumber: true })}
          onStep={(next) =>
            setValue(`questionTypes.${index}.marksPer`, next, { shouldDirty: true, shouldValidate: true })
          }
          invalid={Boolean(rowErrors?.marksPer)}
          describedBy={errorId}
        />
        <span className="whitespace-nowrap text-muted">{plural(marks, "mark", "marks")} each</span>
      </span>

      <span className="hidden whitespace-nowrap text-[15px] text-muted sm:col-start-3 sm:row-start-1 sm:block sm:justify-self-end">
        {subtotal} {plural(subtotal, "mark", "marks")}
      </span>

      <button
        type="button"
        aria-label={`Remove ${questionNoun(type, 2)}`}
        disabled={!canRemove}
        onClick={onRemove}
        className="icon-btn col-start-2 row-start-1 self-start justify-self-end sm:col-start-4 sm:self-center"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>

      {/* Reserved line, so an error appears without moving the rows below. */}
      <p id={errorId} className="col-span-full min-h-[22px] pb-1 text-[13.5px] font-semibold leading-[18px] text-bad">
        {message}
      </p>
    </li>
  );
}
