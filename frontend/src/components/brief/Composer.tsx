"use client";

import { useState } from "react";
import { useDropzone, type FileRejection } from "react-dropzone";
import type { UseFormRegisterReturn } from "react-hook-form";
import { LoaderCircle, Paperclip, X } from "lucide-react";
import {
  ACCEPTED_FILE_TYPES,
  FILE_COUNT_ERROR,
  FILE_TYPE_ERROR,
  MAX_FILE_SIZE,
  formatFileSize,
  getFileError,
  isTextFile,
  readTextPreview
} from "@/lib/assignment-form";
import { cn } from "@/lib/cn";

type ComposerProps = {
  notes: UseFormRegisterReturn;
  notesError?: string;
  file: File | null;
  onFileChange: (file: File | null) => void;
  /** Error from the form for the file (schema or server). */
  fileError?: string;
  /** Shown when a duplicated brief had notes attached that need attaching again. */
  reattachHint?: string;
  busy: boolean;
};

function rejectionMessage(rejections: FileRejection[]) {
  if (rejections.length > 1) {
    return FILE_COUNT_ERROR;
  }

  return getFileError(rejections[0].file) ?? FILE_TYPE_ERROR;
}

/** "Anything else" box, with the reference file attached by button or by dropping it here. */
export function Composer({ notes, notesError, file, onFileChange, fileError, reattachHint, busy }: ComposerProps) {
  const [rejection, setRejection] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ file: File; lines: string[] } | null>(null);
  const fileMessage = rejection ?? fileError;

  const reject = (reason: string) => {
    setRejection(reason);
    setPreview(null);
    onFileChange(null);
  };

  const { getRootProps, getInputProps, open, isDragActive } = useDropzone({
    accept: ACCEPTED_FILE_TYPES,
    maxSize: MAX_FILE_SIZE,
    multiple: false,
    // The box holds a text area, so only the button and dropping open or take files.
    noClick: true,
    noKeyboard: true,
    noPaste: true,
    disabled: busy,
    onDropAccepted: async ([accepted]) => {
      const reason = getFileError(accepted);

      if (reason) {
        reject(reason);
        return;
      }

      setRejection(null);
      setPreview(null);
      onFileChange(accepted);

      if (isTextFile(accepted)) {
        const lines = await readTextPreview(accepted);
        setPreview({ file: accepted, lines });
      }
    },
    onDropRejected: (rejections) => reject(rejectionMessage(rejections))
  });

  const previewLines = preview && preview.file === file ? preview.lines : [];

  return (
    <section
      {...getRootProps({
        className: cn("card grid p-1.5 transition-shadow", isDragActive && "border-violet ring-4 ring-violet-soft")
      })}
    >
      <input
        {...getInputProps({
          "aria-label": "Attach notes (PDF, TXT or MD, up to 10 MB)",
          "aria-describedby": "file-error"
        })}
      />
      <label htmlFor="additionalInstructions" className="sr-only">
        Anything else Prashna should know?
      </label>
      <textarea
        id="additionalInstructions"
        rows={3}
        placeholder="Anything else Prashna should know? For example: a one-hour paper with one question on electrical safety."
        aria-invalid={notesError ? true : undefined}
        aria-describedby="additionalInstructions-error"
        className="min-h-[96px] resize-y rounded-[18px] bg-transparent px-4 py-3.5 text-[17px] leading-relaxed text-ink placeholder:text-[#9A97B0] focus:bg-violet-faint"
        {...notes}
      />
      <p id="additionalInstructions-error" className="px-4 text-sm font-semibold text-bad empty:hidden">
        {notesError}
      </p>

      {isDragActive ? (
        <p className="mx-2.5 mb-2.5 rounded-2xl border-2 border-dashed border-violet bg-violet-faint px-3 py-4 text-center font-semibold text-violet">
          Drop the file to attach it
        </p>
      ) : null}

      {file ? (
        <div className="mx-2.5 mb-2.5 flex items-start gap-2.5 rounded-2xl bg-violet-soft px-3 py-2.5">
          <Paperclip className="mt-0.5 h-[18px] w-[18px] shrink-0 text-violet" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="break-words font-semibold">{file.name}</p>
            <p className="text-sm text-muted">{formatFileSize(file.size)}</p>
            {previewLines.length ? (
              <pre aria-label="First lines of the file" className="mt-1.5 whitespace-pre-wrap break-words font-sans text-[13.5px] leading-snug text-muted">
                {previewLines.join("\n")}
              </pre>
            ) : null}
          </div>
          <button
            type="button"
            aria-label={`Remove ${file.name}`}
            onClick={() => {
              setPreview(null);
              onFileChange(null);
            }}
            className="icon-btn"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : reattachHint ? (
        <p className="mx-4 mb-2.5 text-sm text-muted">{reattachHint}</p>
      ) : null}

      <p id="file-error" className="px-4 text-sm font-semibold text-bad empty:hidden">
        {fileMessage}
      </p>

      <div className="flex flex-wrap items-center gap-2.5 border-t border-line p-2 pl-2.5">
        <button type="button" onClick={open} className="btn-ghost">
          <Paperclip className="h-4 w-4" aria-hidden="true" />
          {file ? "Replace notes" : "Attach notes"}
        </button>
        <span className="hidden text-[13.5px] text-muted sm:inline">PDF, TXT or MD, up to 10 MB</span>
        <button type="submit" disabled={busy} className="btn-primary w-full sm:ml-auto sm:w-auto">
          {busy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" data-testid="submit-spinner" /> : null}
          Generate paper
        </button>
      </div>
    </section>
  );
}
