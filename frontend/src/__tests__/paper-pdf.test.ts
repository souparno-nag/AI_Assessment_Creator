import { afterEach, describe, expect, it, vi } from "vitest";
import type { Paper } from "@/lib/paper";

const renderer = vi.hoisted(() => ({
  register: vi.fn(),
  toBlob: vi.fn(async () => new Blob(["%PDF-1.3"], { type: "application/pdf" }))
}));

vi.mock("@react-pdf/renderer", () => ({
  Document: "DOCUMENT",
  Page: "PAGE",
  Text: "TEXT",
  View: "VIEW",
  StyleSheet: { create: <T>(styles: T) => styles },
  Font: { register: renderer.register },
  pdf: () => ({ toBlob: renderer.toBlob })
}));

const paper: Paper = {
  sections: [{ title: "Section A", instructions: "", questions: [{ text: "Find √49.", options: [], marks: 1, difficulty: "easy", answer: null }] }],
  totalQuestions: 1,
  totalMarks: 1,
  hasAnswers: false
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("PDF fonts", () => {
  it("registers DejaVu Sans once per font location, in regular and bold", async () => {
    const { registerPdfFonts, PDF_FONT_FAMILY } = await import("@/lib/paper-pdf");

    registerPdfFonts();
    registerPdfFonts();

    expect(PDF_FONT_FAMILY).toBe("DejaVu Sans");
    expect(renderer.register).toHaveBeenCalledTimes(1);
    expect(renderer.register).toHaveBeenCalledWith({
      family: "DejaVu Sans",
      fonts: [
        { src: "/fonts/DejaVuSans.ttf", fontWeight: "normal" },
        { src: "/fonts/DejaVuSans-Bold.ttf", fontWeight: "bold" }
      ]
    });

    registerPdfFonts("/elsewhere");
    expect(renderer.register).toHaveBeenCalledTimes(2);
  });

  it("downloads the rendered paper under a file name from its title", async () => {
    const { downloadPaperPdf } = await import("@/lib/paper-pdf");
    const createObjectURL = vi.fn(() => "blob:paper");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const clicked: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this.download);
    });

    await downloadPaperPdf(paper, { title: "Square roots", subject: "Mathematics", className: "Class 8" });

    expect(renderer.toBlob).toHaveBeenCalledTimes(1);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clicked).toEqual(["square-roots.pdf"]);
    click.mockRestore();
  });
});
