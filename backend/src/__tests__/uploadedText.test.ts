import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { extractUploadedText } from "../lib/pdf.js";

let dir: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "uploaded-text-"));
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

// Builds a minimal one-page PDF that draws `text` with a standard font.
function buildPdf(text: string) {
  const content = `BT /F1 24 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return Buffer.from(pdf, "latin1");
}

async function writeUpload(name: string, contents: string | Buffer) {
  const path = join(dir, name);
  await writeFile(path, contents);
  return path;
}

describe("extractUploadedText", () => {
  it("returns an empty string when no file was uploaded", async () => {
    await expect(extractUploadedText(undefined)).resolves.toBe("");
  });

  it("extracts text from a PDF", async () => {
    const path = await writeUpload("notes.pdf", buildPdf("Photosynthesis notes"));

    await expect(
      extractUploadedText({ path, mimetype: "application/pdf", originalname: "notes.pdf" })
    ).resolves.toContain("Photosynthesis notes");
  });

  it("reads plain text files by mimetype", async () => {
    const path = await writeUpload("upload-1", "  Chapter 1: Cells\n");

    await expect(
      extractUploadedText({ path, mimetype: "text/plain", originalname: "chapter.txt" })
    ).resolves.toBe("Chapter 1: Cells");
  });

  it("reads .txt and .md files by extension when the mimetype is generic", async () => {
    const txt = await writeUpload("upload-2", "Text notes");
    const md = await writeUpload("upload-3", "# Markdown notes");

    await expect(
      extractUploadedText({
        path: txt,
        mimetype: "application/octet-stream",
        originalname: "notes.TXT"
      })
    ).resolves.toBe("Text notes");
    await expect(
      extractUploadedText({
        path: md,
        mimetype: "application/octet-stream",
        originalname: "notes.md"
      })
    ).resolves.toBe("# Markdown notes");
  });

  it("ignores unsupported file types", async () => {
    const path = await writeUpload("upload-4", "binary-ish");

    await expect(
      extractUploadedText({ path, mimetype: "image/png", originalname: "diagram.png" })
    ).resolves.toBe("");
  });
});
