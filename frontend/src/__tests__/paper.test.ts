import { describe, expect, it } from "vitest";
import { normalizePaper, pdfFileName, sectionStartNumbers, splitInlineOptions } from "@/lib/paper";

describe("normalizePaper", () => {
  it("reads the shape the backend asks for", () => {
    const paper = normalizePaper({
      studentInfoFields: [{ label: "Name", type: "text" }],
      sections: [
        {
          title: "Section A: Multiple Choice Questions",
          instructions: "Attempt all questions.",
          questions: [
            { prompt: "Which metal conducts best?", type: "mcq", marks: 1, difficulty: "easy", options: ["Silver", "Iron"] },
            { prompt: "State Ohm's law.", type: "short", marks: 2, difficulty: "medium" }
          ]
        }
      ]
    });

    expect(paper).toEqual({
      sections: [
        {
          title: "Section A: Multiple Choice Questions",
          instructions: "Attempt all questions.",
          questions: [
            { text: "Which metal conducts best?", options: ["Silver", "Iron"], marks: 1, difficulty: "easy" },
            { text: "State Ohm's law.", options: [], marks: 2, difficulty: "moderate" }
          ]
        }
      ],
      totalQuestions: 2,
      totalMarks: 3
    });
  });

  it("tolerates the variations real models return", () => {
    const paper = normalizePaper({
      sections: [
        {
          name: "Short answers",
          instruction: "Answer in two lines.",
          questions: [
            { question: "Why is copper used in wires?", marks: "2", difficulty: "Hard" },
            "Define current.",
            { text: "" },
            null
          ]
        },
        { name: "Empty", questions: [] }
      ]
    });

    expect(paper?.sections).toHaveLength(1);
    expect(paper?.sections[0]).toMatchObject({ title: "Short answers", instructions: "Answer in two lines." });
    expect(paper?.sections[0].questions).toEqual([
      { text: "Why is copper used in wires?", options: [], marks: 2, difficulty: "hard" },
      { text: "Define current.", options: [], marks: null, difficulty: null }
    ]);
    // One question has no marks, so the paper has no reliable total.
    expect(paper?.totalMarks).toBeNull();
  });

  it("pulls options out of the question text and strips option markers", () => {
    const paper = normalizePaper({
      sections: [
        {
          title: "A",
          questions: [
            { prompt: "The SI unit of current is (a) volt (b) ohm (c) ampere (d) watt", marks: 1 },
            { prompt: "Pick one", options: ["a) Rubber", "(b) Copper", { text: "C. Glass" }], marks: 1 }
          ]
        }
      ]
    });

    expect(paper?.sections[0].questions[0]).toMatchObject({
      text: "The SI unit of current is",
      options: ["volt", "ohm", "ampere", "watt"]
    });
    expect(paper?.sections[0].questions[1].options).toEqual(["Rubber", "Copper", "Glass"]);
  });

  it("gives untitled sections a letter", () => {
    expect(normalizePaper({ sections: [{ questions: ["Q1"] }, { questions: ["Q2"] }] })?.sections.map((s) => s.title)).toEqual([
      "Section A",
      "Section B"
    ]);
  });

  it("returns null when there is nothing to show", () => {
    expect(normalizePaper(null)).toBeNull();
    expect(normalizePaper({})).toBeNull();
    expect(normalizePaper({ sections: "nope" })).toBeNull();
    expect(normalizePaper({ sections: [{ title: "A", questions: [] }] })).toBeNull();
  });
});

describe("splitInlineOptions", () => {
  it("leaves two-part questions and ordinary brackets alone", () => {
    const text = "Explain the difference between (a) series and (b) parallel circuits.";
    expect(splitInlineOptions(text)).toEqual({ stem: text, options: [] });
    expect(splitInlineOptions("Resistance (in ohms) of a wire")).toEqual({ stem: "Resistance (in ohms) of a wire", options: [] });
  });
});

describe("numbering and file names", () => {
  it("continues question numbers across sections", () => {
    const paper = normalizePaper({ sections: [{ questions: ["a", "b", "c"] }, { questions: ["d"] }, { questions: ["e", "f"] }] });
    expect(paper && sectionStartNumbers(paper)).toEqual([1, 4, 5]);
  });

  it("makes safe PDF file names", () => {
    expect(pdfFileName("Electricity & Circuits: Grade 8")).toBe("electricity-circuits-grade-8.pdf");
    expect(pdfFileName("!!!")).toBe("question-paper.pdf");
  });
});
