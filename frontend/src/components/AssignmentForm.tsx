"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useFieldArray, useForm, useWatch, type UseFormSetError } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowRight, CalendarPlus, CircleAlert, LoaderCircle, Mic, Plus } from "lucide-react";
import { ApiError, NETWORK_ERROR_MESSAGE, createAssignment } from "@/lib/api";
import {
  INSTRUCTIONS_MAX,
  assignmentFormSchema,
  buildAssignmentFormData,
  buildAssignmentTitle,
  calculateTotals,
  createDefaultValues,
  getNextUnusedType,
  mapServerIssues,
  type AssignmentFormValues
} from "@/lib/assignment-form";
import { cn } from "@/lib/cn";
import { todayISO } from "@/lib/date";
import { useAssessmentStore } from "@/store/assessment-store";
import { FieldError } from "@/components/ui/FieldError";
import { FileDropzone } from "@/components/assignment-form/FileDropzone";
import { QUESTION_ROW_GRID, QuestionTypeRow } from "@/components/assignment-form/QuestionTypeRow";

const GENERIC_ERROR = "Something went wrong while creating the assignment. Please try again.";

const labelClass = "mb-2 block text-sm font-semibold text-ink sm:text-[15px]";

/** Applies a failed submit to the form and returns the form-level message (if any). */
function handleSubmitError(error: unknown, setError: UseFormSetError<AssignmentFormValues>) {
  if (!(error instanceof ApiError)) {
    return GENERIC_ERROR;
  }

  if (error.status === 400) {
    const { fieldErrors, formErrors } = mapServerIssues(error.issues);

    fieldErrors.forEach(({ name, message }, index) =>
      setError(name, { type: "server", message }, { shouldFocus: index === 0 })
    );

    if (formErrors.length > 0) {
      return formErrors.join(" ");
    }

    return fieldErrors.length > 0
      ? "Some fields need attention. Please review them and try again."
      : error.message;
  }

  if (error.isNetworkError) {
    return NETWORK_ERROR_MESSAGE;
  }

  return error.status >= 500 ? GENERIC_ERROR : error.message;
}

export function AssignmentForm() {
  const router = useRouter();
  const addAssignment = useAssessmentStore((state) => state.addAssignment);
  const form = useForm<AssignmentFormValues>({
    resolver: zodResolver(assignmentFormSchema),
    defaultValues: createDefaultValues(),
    mode: "onTouched"
  });
  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting }
  } = form;
  const { fields, append, remove } = useFieldArray({ control, name: "questionTypes" });
  const rows = useWatch({ control, name: "questionTypes" });
  const dueDate = useWatch({ control, name: "dueDate" });
  const instructions = useWatch({ control, name: "additionalInstructions" });

  const [formError, setFormError] = useState<string | null>(null);
  const [redirecting, setRedirecting] = useState(false);
  const submitLock = useRef(false);
  const busy = isSubmitting || redirecting;

  const totals = calculateTotals(rows);
  const nextType = getNextUnusedType(rows ?? []);

  const onSubmit = async (values: AssignmentFormValues) => {
    if (submitLock.current) {
      return;
    }

    submitLock.current = true;
    setFormError(null);

    try {
      const { assignmentId } = await createAssignment(buildAssignmentFormData(values));

      addAssignment({
        id: assignmentId,
        title: buildAssignmentTitle(values.subject, values.class),
        subject: values.subject,
        class: values.class,
        dueDate: values.dueDate,
        createdAt: new Date().toISOString(),
        status: "pending"
      });
      // Stay locked while the next page loads.
      setRedirecting(true);
      router.push(`/assignments/${assignmentId}/status`);
    } catch (error) {
      submitLock.current = false;
      setFormError(handleSubmitError(error, setError));
    }
  };

  const describedBy = (id: string) => ({ "aria-describedby": `${id}-error` });
  const { ref: dueDateRef, ...dueDateField } = register("dueDate");

  return (
    <form
      noValidate
      onSubmit={(event) => void handleSubmit(onSubmit)(event)}
      aria-busy={busy}
      className="w-full"
    >
      <fieldset disabled={busy} className="m-0 min-w-0 border-0 p-0">
        <section
          aria-labelledby="assignment-details-heading"
          className="rounded-card border border-white/80 bg-gradient-to-b from-[#F8F8F8] to-[#EAEAEA] p-4 shadow-card sm:p-8"
        >
          <h2 id="assignment-details-heading" className="text-lg font-bold tracking-tight text-ink sm:text-xl">
            Assignment Details
          </h2>
          <p className="mt-0.5 text-sm text-ink-muted">Basic information about your assignment</p>

          <div className="mt-6 grid gap-x-4 sm:grid-cols-2">
            <div>
              <label htmlFor="subject" className={labelClass}>
                Subject
              </label>
              <input
                id="subject"
                type="text"
                autoComplete="off"
                placeholder="e.g. Science"
                aria-invalid={errors.subject ? true : undefined}
                {...describedBy("subject")}
                className="field-input"
                {...register("subject")}
              />
              <FieldError id="subject-error" message={errors.subject?.message} />
            </div>
            <div>
              <label htmlFor="class" className={labelClass}>
                Class
              </label>
              <input
                id="class"
                type="text"
                autoComplete="off"
                placeholder="e.g. Grade 8"
                aria-invalid={errors.class ? true : undefined}
                {...describedBy("class")}
                className="field-input"
                {...register("class")}
              />
              <FieldError id="class-error" message={errors.class?.message} />
            </div>
          </div>

          <div className="mt-2">
            <Controller
              control={control}
              name="file"
              render={({ field, fieldState }) => (
                <FileDropzone
                  file={field.value}
                  onChange={field.onChange}
                  error={fieldState.error?.message}
                  disabled={busy}
                />
              )}
            />
          </div>

          <div className="mt-2">
            <label htmlFor="dueDate" className={labelClass}>
              Due Date
            </label>
            <div className="relative">
              <input
                id="dueDate"
                type="date"
                data-empty={!dueDate}
                aria-invalid={errors.dueDate ? true : undefined}
                {...describedBy("dueDate")}
                className="date-input field-input relative pr-12"
                {...dueDateField}
                ref={(element) => {
                  dueDateRef(element);
                  // Set on the client: this page is prerendered, so a server-side `min` would be stale.
                  if (element) {
                    element.min = todayISO();
                  }
                }}
              />
              <CalendarPlus
                className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink"
                aria-hidden="true"
              />
            </div>
            <FieldError id="dueDate-error" message={errors.dueDate?.message} />
          </div>

          <div className="mt-2">
            <div className={cn("grid items-end gap-3", QUESTION_ROW_GRID)}>
              <h3 className="text-sm font-semibold text-ink sm:text-[15px]">Question Type</h3>
              <span className="hidden md:block" />
              <span className="hidden text-center text-sm font-semibold text-ink md:block" aria-hidden="true">
                No. of Questions
              </span>
              <span className="hidden text-center text-sm font-semibold text-ink md:block" aria-hidden="true">
                Marks
              </span>
            </div>

            <ul className="mt-3 space-y-3 md:space-y-1" aria-label="Question types">
              {fields.map((field, index) => (
                <QuestionTypeRow
                  key={field.id}
                  index={index}
                  form={form}
                  row={rows?.[index]}
                  takenTypes={
                    new Set(
                      (rows ?? []).filter((_, other) => other !== index).map((other) => other.type)
                    )
                  }
                  canRemove={fields.length > 1}
                  onRemove={() => remove(index)}
                />
              ))}
            </ul>
            {errors.questionTypes?.root?.message || errors.questionTypes?.message ? (
              <p className="text-xs text-danger">
                {errors.questionTypes?.root?.message ?? errors.questionTypes?.message}
              </p>
            ) : null}

            <button
              type="button"
              onClick={() => nextType && append({ type: nextType, count: 1, marksPer: 1 })}
              disabled={!nextType}
              className="mt-2 inline-flex items-center gap-3 rounded-full pr-3 text-sm font-semibold text-ink transition disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span className="grid h-10 w-10 place-items-center rounded-full bg-ink text-white shadow-pill">
                <Plus className="h-5 w-5" aria-hidden="true" />
              </span>
              Add Question Type
            </button>
            {!nextType ? (
              <p className="mt-1 text-xs text-ink-subtle">All question types have been added.</p>
            ) : null}

            <dl aria-live="polite" className="mt-5 space-y-1 text-right text-sm text-ink sm:text-[15px]">
              <div>
                <dt className="inline">Total Questions : </dt>
                <dd className="inline font-semibold" data-testid="total-questions">
                  {totals.totalQuestions}
                </dd>
              </div>
              <div>
                <dt className="inline">Total Marks : </dt>
                <dd className="inline font-semibold" data-testid="total-marks">
                  {totals.totalMarks}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-6">
            <label htmlFor="additionalInstructions" className={labelClass}>
              Additional Information (For better output)
            </label>
            <div className="relative">
              <textarea
                id="additionalInstructions"
                rows={4}
                placeholder="e.g Generate a question paper for 3 hour exam duration..."
                aria-invalid={errors.additionalInstructions ? true : undefined}
                {...describedBy("additionalInstructions")}
                className="block w-full resize-y rounded-[20px] border-2 border-dashed border-line-strong bg-white/60 px-4 pb-12 pt-3 text-sm text-ink placeholder:text-ink-subtle aria-[invalid=true]:border-danger"
                {...register("additionalInstructions")}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-3 right-3 grid h-8 w-8 place-items-center rounded-full bg-white text-ink shadow-field"
              >
                <Mic className="h-4 w-4" />
              </span>
            </div>
            <div className="flex items-start justify-between gap-3">
              <FieldError id="additionalInstructions-error" message={errors.additionalInstructions?.message} />
              <span
                className={cn(
                  "shrink-0 pt-1 text-xs",
                  (instructions?.length ?? 0) > INSTRUCTIONS_MAX ? "text-danger" : "text-ink-subtle"
                )}
              >
                {instructions?.length ?? 0}/{INSTRUCTIONS_MAX}
              </span>
            </div>
          </div>
        </section>

        {formError ? (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-2xl border border-[#FDA29B] bg-danger-soft px-4 py-3 text-sm text-danger"
          >
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        ) : null}

        <div className="mt-6 flex items-center justify-center gap-3 sm:justify-between">
          <Link href="/assignments" className="btn-light h-12 px-6 text-[15px]">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Previous
          </Link>
          <button type="submit" disabled={busy} className="btn-dark h-12 min-w-[112px] px-6 text-[15px]">
            Next
            {busy ? (
              <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" data-testid="submit-spinner" />
            ) : (
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
