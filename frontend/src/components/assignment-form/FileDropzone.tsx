"use client";

import { useState } from "react";
import { useDropzone, type FileRejection } from "react-dropzone";
import { CloudUpload, FileText, X } from "lucide-react";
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
import { FieldError } from "@/components/ui/FieldError";

type FileDropzoneProps = {
  file: File | null;
  onChange: (file: File | null) => void;
  /** Error from the form (schema or server). */
  error?: string;
  disabled?: boolean;
};

function rejectionMessage(rejections: FileRejection[]) {
  if (rejections.length > 1) {
    return FILE_COUNT_ERROR;
  }

  return getFileError(rejections[0].file) ?? FILE_TYPE_ERROR;
}

export function FileDropzone({ file, onChange, error, disabled }: FileDropzoneProps) {
  const [rejection, setRejection] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ file: File; lines: string[] } | null>(null);
  const errorId = "file-error";
  const message = rejection ?? error;

  const reject = (reason: string) => {
    setRejection(reason);
    setPreview(null);
    onChange(null);
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: ACCEPTED_FILE_TYPES,
    maxSize: MAX_FILE_SIZE,
    multiple: false,
    // The "Browse Files" button is the keyboard entry point; its click bubbles to the root.
    noKeyboard: true,
    disabled,
    onDropAccepted: async ([accepted]) => {
      const reason = getFileError(accepted);

      if (reason) {
        reject(reason);
        return;
      }

      setRejection(null);
      setPreview(null);
      onChange(accepted);

      if (isTextFile(accepted)) {
        const lines = await readTextPreview(accepted);
        setPreview({ file: accepted, lines });
      }
    },
    onDropRejected: (rejections) => reject(rejectionMessage(rejections))
  });

  const previewLines = preview && preview.file === file ? preview.lines : [];

  return (
    <div>
      <div
        {...getRootProps({
          className: cn(
            "flex cursor-pointer flex-col items-center rounded-[20px] border-2 border-dashed px-4 py-8 text-center transition-colors sm:py-10",
            isDragActive ? "border-ink-muted bg-surface-muted" : "border-line-strong bg-white",
            message && "border-danger",
            disabled && "cursor-not-allowed opacity-60"
          )
        })}
      >
        <input
          {...getInputProps({
            "aria-label": "Upload reference material (PDF, TXT or MD, up to 10MB)",
            "aria-describedby": errorId
          })}
        />
        <CloudUpload className="h-7 w-7 text-ink" aria-hidden="true" />
        <p className="mt-3 text-sm font-medium text-ink sm:text-base">
          {isDragActive ? "Drop the file here" : "Choose a file or drag & drop it here"}
        </p>
        <p className="mt-1 text-xs text-ink-subtle">PDF or TXT, up to 10MB</p>
        <button
          type="button"
          disabled={disabled}
          className="mt-4 h-9 rounded-full bg-surface-muted px-5 text-sm font-medium text-ink transition hover:bg-surface-sunken"
        >
          Browse Files
        </button>
      </div>
      <p className="mt-3 text-center text-sm text-ink-muted">
        Optional: upload notes or a chapter to base the questions on
      </p>

      {file ? (
        <div className="mt-3 flex items-start gap-3 rounded-2xl border border-line bg-white p-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-ink">{file.name}</p>
            <p className="text-xs text-ink-subtle">{formatFileSize(file.size)}</p>
            {previewLines.length > 0 ? (
              <pre
                aria-label="File preview"
                className="mt-2 overflow-hidden whitespace-pre-wrap break-words rounded-lg bg-surface-muted px-3 py-2 font-sans text-xs text-ink-muted"
              >
                {previewLines.join("\n")}
              </pre>
            ) : null}
          </div>
          <button
            type="button"
            aria-label={`Remove ${file.name}`}
            disabled={disabled}
            onClick={() => {
              setPreview(null);
              onChange(null);
            }}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-muted transition hover:bg-surface-sunken hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <FieldError id={errorId} message={message} />
    </div>
  );
}
