import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { PDFParse } from "pdf-parse";

export type UploadedFile = {
  path: string;
  mimetype?: string;
  originalname?: string;
};

const textExtensions = new Set([".txt", ".md"]);

export async function extractUploadedText(file?: UploadedFile) {
  if (!file) {
    return "";
  }

  const extension = extname(file.originalname ?? "").toLowerCase();
  const isPdf = file.mimetype === "application/pdf" || extension === ".pdf";
  const isText =
    file.mimetype?.startsWith("text/") === true || textExtensions.has(extension);

  if (isPdf) {
    const parser = new PDFParse({ data: new Uint8Array(await readFile(file.path)) });

    try {
      // pageJoiner "" drops the default "-- 1 of N --" page markers from the text.
      const parsed = await parser.getText({ pageJoiner: "" });
      return parsed.text.trim();
    } finally {
      await parser.destroy();
    }
  }

  if (isText) {
    const text = await readFile(file.path, "utf8");
    return text.trim();
  }

  return "";
}
