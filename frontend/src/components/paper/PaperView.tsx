"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CircleAlert,
  Download,
  Eye,
  EyeOff,
  FileSearch,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  SignalHigh,
  SignalLow,
  SignalMedium,
  type LucideIcon
} from "lucide-react";
import { ApiError, describeApiError, getAssignmentOutput } from "@/lib/api";
import { classPhrase } from "@/lib/assignment-form";
import { cn } from "@/lib/cn";
import {
  DIFFICULTY_LABELS,
  DURATION_CHOICES,
  classHeading,
  formatDuration,
  normalizePaper,
  paperDurationMinutes,
  schoolNameOrDefault,
  sectionStartNumbers,
  type Difficulty,
  type Paper
} from "@/lib/paper";
import { useRegenerate } from "@/lib/use-regenerate";
import { useAssessmentStore, useStoreHydrated } from "@/store/assessment-store";
import { showToast } from "@/store/toast-store";
import type { AssignmentStatus } from "@/types/assignment";

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; paper: Paper }
  | { kind: "unreadable" }
  | { kind: "not-ready"; status: AssignmentStatus }
  | { kind: "not-found" }
  | { kind: "error"; message: string };

const DIFFICULTY_STYLES: Record<Difficulty, string> = {
  easy: "bg-easy-soft text-easy",
  moderate: "bg-moderate-soft text-moderate",
  hard: "bg-hard-soft text-hard"
};

/** Rising signal bars, so the level reads by shape as well as colour. */
const DIFFICULTY_ICONS: Record<Difficulty, LucideIcon> = {
  easy: SignalLow,
  moderate: SignalMedium,
  hard: SignalHigh
};

const STUDENT_FIELDS = ["Name", "Roll number", "Section"];

function DifficultyTag({ level }: { level: Difficulty }) {
  const Icon = DIFFICULTY_ICONS[level];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full py-0.5 pl-2 pr-2.5 text-[12.5px] font-bold",
        DIFFICULTY_STYLES[level]
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
      {DIFFICULTY_LABELS[level]}
    </span>
  );
}

/**
 * The school at the top of the paper, as a blank the teacher can fill in. It is kept once per
 * browser. Cleared, it falls back to the default once the teacher leaves the blank.
 */
function SchoolBlank({ schoolName }: { schoolName: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? schoolName;
  const placeholder = "Your school's name";

  return (
    <textarea
      rows={1}
      cols={Math.min(Math.max((value || placeholder).length, 3), 40)}
      autoComplete="organization"
      spellCheck={false}
      aria-label="School name"
      placeholder={placeholder}
      className="blank resize-none overflow-hidden text-center font-display text-[19px] font-bold leading-snug sm:text-[22px]"
      value={value}
      onFocus={() => setDraft(schoolName)}
      onBlur={() => setDraft(null)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
      onChange={(event) => {
        const next = event.target.value.replace(/\s*\n\s*/g, " ");
        setDraft(next);
        useAssessmentStore.getState().setSchoolName(next);
      }}
    />
  );
}

/** The time allowed as a blank the teacher can change for this paper. */
function DurationBlank({ assignmentId, minutes }: { assignmentId: string; minutes: number | null }) {
  // A default above the usual range (a very long paper) still shows as itself.
  const choices = minutes === null || DURATION_CHOICES.includes(minutes) ? DURATION_CHOICES : [...DURATION_CHOICES, minutes].sort((a, b) => a - b);

  return (
    <select
      aria-label="Time allowed"
      className="blank cursor-pointer appearance-none font-bold"
      value={minutes ?? ""}
      onChange={(event) => {
        const value = Number(event.target.value);
        useAssessmentStore.getState().setPaperDuration(assignmentId, value > 0 ? value : null);
      }}
    >
      {minutes === null ? <option value="">not set</option> : null}
      {choices.map((choice) => (
        <option key={choice} value={choice}>
          {formatDuration(choice)}
        </option>
      ))}
    </select>
  );
}

/** The answers alone, grouped by section and numbered to match the questions. */
function AnswerKey({ paper, starts }: { paper: Paper; starts: number[] }) {
  return (
    <article aria-labelledby="answer-key-title" className="card px-4 py-6 sm:px-12 sm:py-10">
      <h2 id="answer-key-title" className="font-display text-[26px] font-bold leading-tight">Answer key</h2>
      {paper.sections.map((section, sectionIndex) => (
        <section key={sectionIndex} className="mt-6">
          <h3 className="font-display text-xl font-bold">{section.title}</h3>
          <ol start={starts[sectionIndex]} className="mt-3 grid list-decimal gap-2.5 pl-6 marker:font-semibold">
            {section.questions.map((question, questionIndex) => (
              <li key={questionIndex} className="break-words pl-1">
                {question.answer ?? <span className="italic text-muted">No answer given</span>}
              </li>
            ))}
          </ol>
        </section>
      ))}
    </article>
  );
}

function Message({ icon, title, children }: { icon: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <section className="card grid justify-items-start gap-3 px-6 py-8">
      {icon}
      <h1 className="font-display text-[26px] font-bold">{title}</h1>
      {children}
    </section>
  );
}

export function PaperView({ assignmentId }: { assignmentId: string }) {
  const summary = useAssessmentStore((state) => state.assignments.find((item) => item.id === assignmentId));
  const hydrated = useStoreHydrated();
  const storedSchool = useAssessmentStore((state) => state.settings.schoolName);
  // Stored values only count once loaded, so server and client render the same header.
  const schoolName = schoolNameOrDefault(hydrated ? storedSchool : "");
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState(false);
  // Answers stay out of the page until the teacher asks for them.
  const [showKey, setShowKey] = useState(false);
  const { regenerate: regeneratePaper, pendingId } = useRegenerate();

  useEffect(() => {
    let cancelled = false;

    getAssignmentOutput(assignmentId)
      .then((response) => {
        if (cancelled) {
          return;
        }

        // Keep the list in step with what the server says.
        useAssessmentStore.getState().setCurrentStatus({ assignmentId, status: response.status, quiet: true });

        if (response.status !== "completed") {
          setState({ kind: "not-ready", status: response.status });
          return;
        }

        const paper = normalizePaper(response.generatedPaper);
        setState(paper ? { kind: "ready", paper } : { kind: "unreadable" });
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }

        setState(
          error instanceof ApiError && error.status === 404
            ? { kind: "not-found" }
            : { kind: "error", message: describeApiError(error) }
        );
      });

    return () => {
      cancelled = true;
    };
  }, [assignmentId, attempt]);

  const title = summary?.title ?? "Question paper";
  // The server keeps the brief, so any paper that loaded can be written again.
  const regenerate = (
    <button
      type="button"
      className="btn-ghost"
      disabled={pendingId === assignmentId}
      onClick={() => void regeneratePaper(assignmentId)}
    >
      {pendingId === assignmentId ? (
        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
      )}
      Regenerate
    </button>
  );

  if (state.kind === "loading") {
    return (
      <div aria-busy="true" className="grid gap-5">
        <span className="sr-only">Loading the paper</span>
        <div className="h-10 w-72 animate-pulse rounded-xl bg-violet-soft" />
        <div className="h-96 animate-pulse rounded-card bg-surface" />
      </div>
    );
  }

  if (state.kind === "not-found") {
    return (
      <Message icon={<FileSearch className="h-8 w-8 text-muted" aria-hidden="true" />} title="Paper not found">
        <p className="max-w-[52ch] text-muted">The server has no paper at this address. The link may be wrong, or the paper was removed.</p>
        <Link href="/assignments" className="btn-primary mt-2">Back to papers</Link>
      </Message>
    );
  }

  if (state.kind === "error") {
    return (
      <Message icon={<CircleAlert className="h-8 w-8 text-bad" aria-hidden="true" />} title="Couldn't load the paper">
        <p className="text-muted">{state.message}</p>
        <button
          type="button"
          className="btn-ghost mt-2"
          onClick={() => {
            setState({ kind: "loading" });
            setAttempt((value) => value + 1);
          }}
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Try again
        </button>
      </Message>
    );
  }

  if (state.kind === "not-ready") {
    const failed = state.status === "failed";
    return (
      <Message
        icon={failed ? <CircleAlert className="h-8 w-8 text-bad" aria-hidden="true" /> : <LoaderCircle className="h-8 w-8 animate-spin text-violet" aria-hidden="true" />}
        title={failed ? "This paper couldn't be written" : "This paper is still being written"}
      >
        <p className="text-muted">{failed ? "See what went wrong and try again." : "Follow its progress, or come back when the bell says it's ready."}</p>
        <Link href={`/assignments/${assignmentId}/status`} className="btn-primary mt-2">
          {failed ? "See what happened" : "See progress"}
        </Link>
      </Message>
    );
  }

  if (state.kind === "unreadable") {
    return (
      <Message icon={<CircleAlert className="h-8 w-8 text-bad" aria-hidden="true" />} title="The paper came back in a form Prashna can't show">
        <p className="max-w-[56ch] text-muted">
          The writer finished, but its answer had no sections with questions in it. Regenerate the paper to get a new one.
        </p>
        <div className="mt-2 flex flex-wrap gap-2.5">
          {regenerate}
          <Link href="/assignments" className="btn-ghost">Back to papers</Link>
        </div>
      </Message>
    );
  }

  const { paper } = state;
  const starts = sectionStartNumbers(paper);
  const durationMinutes = paperDurationMinutes(paper.totalMarks, hydrated ? summary?.durationMinutes : undefined);
  const className = summary ? classPhrase(summary.class) : "";
  const classLine = classHeading(className);
  const meta = { title, subject: summary?.subject ?? "", className, schoolName, durationMinutes };

  const download = async () => {
    setDownloading(true);

    try {
      const { downloadPaperPdf } = await import("@/lib/paper-pdf");
      await downloadPaperPdf(paper, meta);
    } catch {
      showToast("The PDF couldn't be created. Try again.");
    } finally {
      setDownloading(false);
    }
  };

  const downloadKey = async () => {
    setDownloadingKey(true);

    try {
      const { downloadAnswerKeyPdf } = await import("@/lib/paper-pdf");
      await downloadAnswerKeyPdf(paper, meta);
    } catch {
      showToast("The answer key PDF couldn't be created. Try again.");
    } finally {
      setDownloadingKey(false);
    }
  };

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <Link href="/assignments" className="btn-ghost">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Papers
        </Link>
        <div className="flex flex-wrap gap-2">
          {summary ? (
            <Link href={`/assignments/new?from=${encodeURIComponent(assignmentId)}`} className="btn-ghost">
              Edit brief
            </Link>
          ) : null}
          {regenerate}
          <button type="button" className="btn-primary" disabled={downloading} onClick={() => void download()}>
            {downloading ? (
              <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4" aria-hidden="true" />
            )}
            {downloading ? "Preparing PDF" : "Download PDF"}
          </button>
        </div>
      </div>

      <article className="card px-4 py-6 sm:px-12 sm:py-10">
        <header className="grid gap-1 border-b border-line pb-[18px]">
          <div className="mb-1 flex justify-center">
            <SchoolBlank schoolName={schoolName} />
          </div>
          <h1 className="break-words text-center font-display text-[26px] font-bold leading-tight sm:text-[32px]">{title}</h1>
          <p className="mt-2 flex flex-wrap justify-center gap-x-[22px] gap-y-1.5 text-center text-[15px]">
            {summary ? (
              <>
                <span>Subject: <b>{summary.subject}</b></span>
                <span>{classLine.label ? <>{classLine.label}: </> : null}<b>{classLine.value}</b></span>
                <span>
                  Time allowed: <DurationBlank assignmentId={assignmentId} minutes={durationMinutes} />
                </span>
              </>
            ) : durationMinutes !== null ? (
              <span>Time allowed: <b>{formatDuration(durationMinutes)}</b></span>
            ) : null}
            {paper.totalMarks !== null ? <span>Maximum marks: <b>{paper.totalMarks}</b></span> : null}
            <span>Questions: <b>{paper.totalQuestions}</b></span>
          </p>
        </header>

        <div className="mt-[18px] flex flex-wrap gap-x-[26px] gap-y-3 text-[15px] text-muted">
          {STUDENT_FIELDS.map((label) => (
            <span key={label} className="inline-flex items-end gap-2">
              {label}
              <span aria-hidden="true" className="inline-block h-5 w-[130px] border-b-[1.5px] border-[#C9C5DD] sm:w-[150px]" />
            </span>
          ))}
        </div>

        {paper.sections.map((section, sectionIndex) => (
          <section key={sectionIndex} className="mt-7">
            <h2 className="font-display text-2xl font-bold">{section.title}</h2>
            {section.instructions ? <p className="mt-1 text-muted">{section.instructions}</p> : null}
            <ol start={starts[sectionIndex]} className="mt-3.5 grid list-decimal gap-4 pl-6 marker:font-semibold">
              {section.questions.map((question, questionIndex) => (
                <li key={questionIndex} className="pl-1">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2.5 gap-y-1.5 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
                    <div className="min-w-0 break-words">
                      {question.text}
                      {question.options.length ? (
                        <ol type="a" className="mt-2 grid list-[lower-alpha] gap-1 pl-[22px] text-[15px] text-[#3E3A57] sm:grid-cols-2 sm:gap-x-5">
                          {question.options.map((option, optionIndex) => (
                            <li key={optionIndex}>{option}</li>
                          ))}
                        </ol>
                      ) : null}
                    </div>
                    {question.difficulty ? (
                      <span className="col-start-1 row-start-2 justify-self-start sm:col-start-2 sm:row-start-1">
                        <DifficultyTag level={question.difficulty} />
                      </span>
                    ) : null}
                    {question.marks !== null ? (
                      <span className="col-start-2 row-start-1 whitespace-nowrap text-sm text-muted sm:col-start-3">
                        {question.marks} {question.marks === 1 ? "mark" : "marks"}
                      </span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </article>

      {paper.hasAnswers ? (
        <div className="grid gap-5">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-ghost"
              aria-expanded={showKey}
              aria-controls="answer-key"
              onClick={() => setShowKey((value) => !value)}
            >
              {showKey ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              {showKey ? "Hide answer key" : "Show answer key"}
            </button>
            {showKey ? (
              <button type="button" className="btn-ghost" disabled={downloadingKey} onClick={() => void downloadKey()}>
                {downloadingKey ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="h-4 w-4" aria-hidden="true" />
                )}
                {downloadingKey ? "Preparing answer key" : "Download answer key"}
              </button>
            ) : null}
          </div>
          <div id="answer-key">{showKey ? <AnswerKey paper={paper} starts={starts} /> : null}</div>
        </div>
      ) : (
        <p className="text-[15px] text-muted">This paper came without answers. Regenerate it to get an answer key.</p>
      )}
    </div>
  );
}
