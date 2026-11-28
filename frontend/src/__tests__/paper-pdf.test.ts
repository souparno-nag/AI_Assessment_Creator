import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Paper } from "@/lib/paper";
import type { PaperMeta } from "@/lib/paper-pdf";

const renderer = vi.hoisted(() => ({
  register: vi.fn(),
  toBlob: vi.fn(async () => new Blob(["%PDF-1.3"], { type: "application/pdf" }))
}));

// Plain elements stand in for the renderer's, so a document can be read as markup.
vi.mock("@react-pdf/renderer", async () => {
  const { createElement: h } = await import("react");
  const block = ({ children }: { children?: React.ReactNode }) => h("div", null, children);
  // Views keep their (flattened) style, so drawings such as the difficulty meter can be read.
  const view = ({ children, style }: { children?: React.ReactNode; style?: object | object[] }) =>
    h("div", { "data-style": JSON.stringify(Object.assign({}, ...[style ?? {}].flat())) }, children);
  const text = ({ children }: { children?: React.ReactNode }) => h("span", null, children);

  return {
    Document: block,
    Page: block,
    View: view,
    Text: text,
    StyleSheet: { create: <T,>(styles: T) => styles },
    Font: { register: renderer.register },
    pdf: () => ({ toBlob: renderer.toBlob })
  };
});

const paper: Paper = {
  sections: [{ title: "Section A", instructions: "", questions: [{ text: "Find √49.", options: [], marks: 1, difficulty: "easy", answer: null }] }],
  totalQuestions: 1,
  totalMarks: 1,
  hasAnswers: false
};

const answered: Paper = {
  sections: [
    {
      title: "Section A",
      instructions: "Answer all questions.",
      questions: [
        { text: "Find √49.", options: [], marks: 1, difficulty: "easy", answer: "7" },
        { text: "Which is a conductor?", options: ["Rubber", "Copper"], marks: 1, difficulty: "moderate", answer: "(b) Copper, a metal" }
      ]
    },
    {
      title: "Section B",
      instructions: "",
      questions: [{ text: "State Ohm's law.", options: [], marks: 3, difficulty: "hard", answer: null }]
    }
  ],
  totalQuestions: 3,
  totalMarks: 5,
  hasAnswers: true
};

const meta: PaperMeta = {
  title: "Square roots",
  subject: "Mathematics",
  className: "Class 8",
  schoolName: "Delhi Public School, Bokaro Steel City",
  durationMinutes: 90
};

/** The document's text, one string per text element. */
const textOf = (element: React.ReactElement) =>
  Array.from(new DOMParser().parseFromString(renderToStaticMarkup(element), "text/html").querySelectorAll("span"))
    .filter((span) => !span.parentElement?.closest("span"))
    .map((span) => span.textContent);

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

    await downloadPaperPdf(paper, meta);

    expect(renderer.toBlob).toHaveBeenCalledTimes(1);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clicked).toEqual(["square-roots.pdf"]);
    click.mockRestore();
  });
});

describe("question paper PDF", () => {
  it("heads the paper with school, title, subject, class, time allowed, maximum marks and questions", async () => {
    const { PaperDocument } = await import("@/lib/paper-pdf");
    const text = textOf(createElement(PaperDocument, { paper: answered, meta }));

    expect(text.slice(0, 7)).toEqual([
      "Delhi Public School, Bokaro Steel City",
      "Square roots",
      "Subject: Mathematics",
      "Class 8",
      "Time allowed: 1 hour 30 minutes",
      "Maximum marks: 5",
      "Questions: 3"
    ]);
    expect(text).toContain("Roll number");
    expect(text).toContain("Find √49.");
  });

  it("leaves out an empty school line, an unknown time and unknown marks", async () => {
    const { PaperDocument } = await import("@/lib/paper-pdf");
    const text = textOf(
      createElement(PaperDocument, {
        paper: { ...paper, totalMarks: null },
        meta: { ...meta, className: "8th", schoolName: "", durationMinutes: null }
      })
    );

    expect(text.slice(0, 4)).toEqual(["Square roots", "Subject: Mathematics", "Class: 8th", "Questions: 1"]);
    expect(text.join(" ")).not.toMatch(/Time allowed|Maximum marks|Delhi/);
  });

  it("never prints the answers", async () => {
    const { PaperDocument } = await import("@/lib/paper-pdf");
    const text = textOf(createElement(PaperDocument, { paper: answered, meta })).join("\n");

    expect(text).not.toContain("a metal");
    expect(text).not.toMatch(/^7$/m);
    expect(text).not.toContain("Answer key");
  });
});

describe("difficulty meter", () => {
  /** Each meter's bar colours: a row of exactly three coloured bars. */
  const metersOf = (element: React.ReactElement) => {
    const page = new DOMParser().parseFromString(renderToStaticMarkup(element), "text/html");
    const style = (node: Element) => JSON.parse(node.getAttribute("data-style") ?? "{}");

    return Array.from(page.querySelectorAll("div[data-style]"))
      .filter((node) => node.children.length === 3 && Array.from(node.children).every((bar) => style(bar).backgroundColor))
      .map((node) => Array.from(node.children).map((bar) => ({ color: style(bar).backgroundColor, height: style(bar).height })));
  };

  it("draws three rising bars before each level, 1, 2 or 3 filled in its colour", async () => {
    const { DIFFICULTY_COLORS, METER_EMPTY_COLOR, PaperDocument } = await import("@/lib/paper-pdf");
    const meters = metersOf(createElement(PaperDocument, { paper: answered, meta }));

    expect(meters.map((bars) => bars.map((bar) => bar.color))).toEqual([
      [DIFFICULTY_COLORS.easy, METER_EMPTY_COLOR, METER_EMPTY_COLOR],
      [DIFFICULTY_COLORS.moderate, DIFFICULTY_COLORS.moderate, METER_EMPTY_COLOR],
      [DIFFICULTY_COLORS.hard, DIFFICULTY_COLORS.hard, DIFFICULTY_COLORS.hard]
    ]);
    for (const bars of meters) {
      expect(bars[0].height).toBeLessThan(bars[1].height);
      expect(bars[1].height).toBeLessThan(bars[2].height);
    }
  });

  it("keeps the label and marks as text, and draws no meter without a difficulty", async () => {
    const { PaperDocument } = await import("@/lib/paper-pdf");
    const element = createElement(PaperDocument, { paper: answered, meta });
    const text = textOf(element);

    expect(text).toEqual(expect.arrayContaining(["Easy", "Moderate", "Hard", "[1]", "[3]"]));

    const unrated: Paper = {
      ...paper,
      sections: [{ ...paper.sections[0], questions: [{ ...paper.sections[0].questions[0], difficulty: null }] }]
    };
    expect(metersOf(createElement(PaperDocument, { paper: unrated, meta }))).toEqual([]);
    expect(textOf(createElement(PaperDocument, { paper: unrated, meta }))).toContain("[1]");
  });
});

describe("answer key PDF", () => {
  it("renders the answers under the same header, without the student lines or the questions", async () => {
    const { AnswerKeyDocument } = await import("@/lib/paper-pdf");
    const text = textOf(createElement(AnswerKeyDocument, { paper: answered, meta }));

    expect(text).toEqual([
      "Delhi Public School, Bokaro Steel City",
      "Square roots — Answer key",
      "Subject: Mathematics",
      "Class 8",
      "Time allowed: 1 hour 30 minutes",
      "Maximum marks: 5",
      "Questions: 3",
      "Section A",
      "1.",
      "7",
      "2.",
      "(b) Copper, a metal",
      "Section B",
      "3.",
      "No answer given",
      // The footer, which the renderer fills in on each page.
      ""
    ]);
  });

  it("saves under its own file name", async () => {
    const { downloadAnswerKeyPdf } = await import("@/lib/paper-pdf");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:key"), revokeObjectURL: vi.fn() }));
    const clicked: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this.download);
    });

    await downloadAnswerKeyPdf(answered, meta);

    expect(clicked).toEqual(["square-roots-answer-key.pdf"]);
    click.mockRestore();
  });
});
