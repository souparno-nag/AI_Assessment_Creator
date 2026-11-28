"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useFieldArray, useForm, useWatch, type UseFormSetError } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CircleAlert, Plus } from "lucide-react";
import { ApiError, createAssignment, describeApiError } from "@/lib/api";
import {
  assignmentFormSchema,
  buildAssignmentFormData,
  buildAssignmentTitle,
  calculateTotals,
  createDefaultValues,
  getNextUnusedType,
  mapServerIssues,
  plural,
  type AssignmentFormValues
} from "@/lib/assignment-form";
import { todayISO } from "@/lib/date";
import { useAssessmentStore } from "@/store/assessment-store";
import { Composer } from "./Composer";
import { QuestionSentence } from "./QuestionSentence";

export type BriefSource = {
  title: string;
  /** Plain sentences telling the teacher what still needs doing (re-attach notes, new date). */
  notes: string[];
  hadFile: boolean;
};

type BriefFormProps = {
  initial?: AssignmentFormValues;
  basedOn?: BriefSource;
};

const BRIEF_FIELDS = ["subject", "topic", "class", "dueDate"] as const;

/** Applies a failed submit to the form and returns the form-level message, if any. */
function handleSubmitError(error: unknown, setError: UseFormSetError<AssignmentFormValues>) {
  if (error instanceof ApiError && error.status === 400) {
    const { fieldErrors, formErrors } = mapServerIssues(error.issues);

    fieldErrors.forEach(({ name, message }, index) =>
      setError(name, { type: "server", message }, { shouldFocus: index === 0 })
    );

    if (formErrors.length > 0) {
      return formErrors.join(" ");
    }

    return fieldErrors.length > 0 ? "Some parts of the brief need fixing. They're marked in red." : error.message;
  }

  return describeApiError(error);
}

export function BriefForm({ initial, basedOn }: BriefFormProps) {
  const router = useRouter();
  const addAssignment = useAssessmentStore((state) => state.addAssignment);
  const form = useForm<AssignmentFormValues>({
    resolver: zodResolver(assignmentFormSchema),
    defaultValues: initial ?? createDefaultValues(),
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
  const values = useWatch({ control });
  const rows = values.questionTypes ?? [];

  const [formError, setFormError] = useState<string | null>(null);
  const [redirecting, setRedirecting] = useState(false);
  const submitLock = useRef(false);
  const busy = isSubmitting || redirecting;

  const { totalQuestions, totalMarks } = calculateTotals(rows);
  const nextType = getNextUnusedType(rows);
  const briefErrors = BRIEF_FIELDS.map((name) => errors[name]?.message).filter(Boolean);

  const onSubmit = async (submitted: AssignmentFormValues) => {
    if (submitLock.current) {
      return;
    }

    submitLock.current = true;
    setFormError(null);

    try {
      const { assignmentId, jobId } = await createAssignment(buildAssignmentFormData(submitted));

      addAssignment({
        id: assignmentId,
        runId: jobId,
        title: buildAssignmentTitle(submitted.subject, submitted.class, submitted.topic),
        topic: submitted.topic,
        subject: submitted.subject,
        class: submitted.class,
        dueDate: submitted.dueDate,
        createdAt: new Date().toISOString(),
        status: "pending",
        questionTypes: submitted.questionTypes.map(({ type, count, marksPer }) => ({ type, count, marksPer })),
        instructions: submitted.additionalInstructions,
        fileName: submitted.file?.name ?? null
      });
      // Stay locked while the progress page loads.
      setRedirecting(true);
      router.push(`/assignments/${assignmentId}/status`);
    } catch (error) {
      submitLock.current = false;
      setFormError(handleSubmitError(error, setError));
    }
  };

  const dueDateField = register("dueDate");

  const blank = (name: "subject" | "topic" | "class", placeholder: string, label: string) => {
    const value = values[name] ?? "";

    return (
      <input
        id={`brief-${name}`}
        type="text"
        autoComplete="off"
        placeholder={placeholder}
        aria-label={label}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby="brief-errors"
        size={Math.max((value || placeholder).length, 3)}
        className="blank"
        {...register(name)}
      />
    );
  };

  return (
    <form
      noValidate
      aria-busy={busy}
      onSubmit={(event) => void handleSubmit(onSubmit)(event)}
    >
      <fieldset disabled={busy} className="m-0 grid min-w-0 gap-6 border-0 p-0">
        <div className="grid gap-3">
          <h1 className="text-[17px] text-muted">
            {basedOn ? `Based on ${basedOn.title}. Change anything, then generate.` : "Tell Prashna what to write."}
          </h1>
          {basedOn?.notes.length ? (
            <ul className="grid gap-1 text-[15px] text-muted">
              {basedOn.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="grid gap-1">
          <p className="font-display text-[27px] font-medium leading-[1.5] tracking-[-0.01em] sm:text-[40px] sm:leading-[1.45]">
            Write a {blank("subject", "subject", "Subject")} paper on{" "}
            {blank("topic", "any topic", "Topic or chapter (optional)")} for {blank("class", "class", "Class")}, due by{" "}
            <input
              id="brief-dueDate"
              type="date"
              aria-label="Due date"
              aria-invalid={errors.dueDate ? true : undefined}
              aria-describedby="brief-errors"
              className="blank blank-date"
              {...dueDateField}
              ref={(element) => {
                dueDateField.ref(element);
                // Set on the client: this page is prerendered, so a server-side `min` would be stale.
                if (element) {
                  element.min = todayISO();
                }
              }}
            />
            .
          </p>
          <p id="brief-errors" aria-live="polite" className="min-h-[24px] text-[15px] font-semibold text-bad">
            {briefErrors.length ? `${briefErrors.join(". ")}.` : null}
          </p>
        </div>

        <section aria-labelledby="mix-heading" className="card grid px-4 py-4 sm:px-6 sm:py-5">
          <h2 id="mix-heading" className="text-[15px] font-bold text-muted">
            Questions, one sentence per section
          </h2>
          <ul className="grid" aria-label="Sections">
            {fields.map((field, index) => (
              <QuestionSentence
                key={field.id}
                index={index}
                form={form}
                row={rows[index] as AssignmentFormValues["questionTypes"][number] | undefined}
                takenTypes={new Set(rows.filter((_, other) => other !== index).map((other) => other.type ?? ""))}
                canRemove={fields.length > 1}
                onRemove={() => remove(index)}
              />
            ))}
          </ul>
          <button
            type="button"
            disabled={!nextType}
            onClick={() => nextType && append({ type: nextType, count: 1, marksPer: 1 })}
            className="inline-flex items-center gap-2 justify-self-start rounded-full pb-1 pt-3 font-bold text-violet disabled:cursor-not-allowed disabled:text-muted"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {nextType ? "Add another kind of question" : "All four kinds of question are in"}
          </button>
          <p aria-live="polite" className="mt-3 border-t border-line pt-3.5 font-display text-[21px] sm:text-[25px]">
            That&apos;s{" "}
            <b className="font-bold text-violet">
              <span data-testid="total-questions">{totalQuestions}</span>{" "}
              {plural(totalQuestions, "question", "questions")}
            </b>{" "}
            for{" "}
            <b className="font-bold text-violet">
              <span data-testid="total-marks">{totalMarks}</span> {plural(totalMarks, "mark", "marks")}
            </b>
            .
          </p>
        </section>

        <Controller
          control={control}
          name="file"
          render={({ field, fieldState }) => (
            <Composer
              notes={register("additionalInstructions")}
              notesError={errors.additionalInstructions?.message}
              file={field.value}
              onFileChange={field.onChange}
              fileError={fieldState.error?.message}
              reattachHint={
                basedOn?.hadFile
                  ? "The original brief had notes attached. Files aren't kept in the browser, so attach them again if you want them used."
                  : undefined
              }
              busy={busy}
            />
          )}
        />

        {formError ? (
          <div role="alert" className="flex items-start gap-2.5 rounded-2xl bg-bad-soft px-4 py-3 text-[15px] font-semibold text-bad">
            <CircleAlert className="mt-0.5 h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        ) : null}
      </fieldset>
    </form>
  );
}
