import { describe, expect, it } from "vitest";
import {
  DURATION_CHOICES,
  answerKeyFileName,
  defaultDurationMinutes,
  formatDuration,
  normalizePaper,
  paperDurationMinutes,
  pdfFileName,
  sectionStartNumbers,
  splitInlineOptions
} from "@/lib/paper";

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
            { text: "Which metal conducts best?", options: ["Silver", "Iron"], marks: 1, difficulty: "easy", answer: null },
            { text: "State Ohm's law.", options: [], marks: 2, difficulty: "moderate", answer: null }
          ]
        }
      ],
      totalQuestions: 2,
      totalMarks: 3,
      hasAnswers: false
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
      { text: "Why is copper used in wires?", options: [], marks: 2, difficulty: "hard", answer: null },
      { text: "Define current.", options: [], marks: null, difficulty: null, answer: null }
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

describe("answers", () => {
  const answerOf = (question: Record<string, unknown>) =>
    normalizePaper({ sections: [{ questions: [{ prompt: "Q", ...question }] }] })?.sections[0].questions[0].answer;

  it("reads the answer and its variants, trimmed", () => {
    expect(answerOf({ answer: "  (c) ampere " })).toBe("(c) ampere");
    expect(answerOf({ options: ["V = IR", "P = VI"], answers: ["Ohm's law", " V = IR "] })).toBe("Ohm's law; V = IR");
    expect(answerOf({ answers: "Copper" })).toBe("Copper");
    expect(answerOf({ solution: "x = 4, since 2x = 8" })).toBe("x = 4, since 2x = 8");
    expect(answerOf({ correctAnswer: "Silver" })).toBe("Silver");
    expect(answerOf({ correct_answer: 12 })).toBe("12");
    expect(answerOf({ correctOption: "b" })).toBe("b");
  });

  it("takes the first usable key in order", () => {
    expect(answerOf({ answer: "  ", solution: "From the solution", correctOption: "a" })).toBe("From the solution");
    expect(answerOf({ answer: "First", correctAnswer: "Second" })).toBe("First");
  });

  it("gives null for anything else", () => {
    expect(answerOf({})).toBeNull();
    expect(answerOf({ answer: { text: "nested" } })).toBeNull();
    expect(answerOf({ answer: "", answers: [] })).toBeNull();
    expect(answerOf({ answer: null, solution: true })).toBeNull();
  });

  it("doesn't read options listed under answers as the answer", () => {
    const question = normalizePaper({ sections: [{ questions: [{ prompt: "Pick one", answers: ["Rubber", "Copper"] }] }] })
      ?.sections[0].questions[0];

    expect(question).toMatchObject({ options: ["Rubber", "Copper"], answer: null });
    expect(answerOf({ options: ["Rubber", "Copper"], answers: ["Copper"] })).toBe("Copper");
  });

  it("marks papers with at least one answer", () => {
    const paper = normalizePaper({ sections: [{ questions: [{ prompt: "A", answer: "Yes" }, { prompt: "B" }] }] });

    expect(paper?.hasAnswers).toBe(true);
    expect(paper?.sections[0].questions[1].answer).toBeNull();
    expect(normalizePaper({ sections: [{ questions: ["A", { prompt: "B" }] }] })?.hasAnswers).toBe(false);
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
    expect(answerKeyFileName("Electricity & Circuits: Grade 8")).toBe("electricity-circuits-grade-8-answer-key.pdf");
    expect(answerKeyFileName("")).toBe("question-paper-answer-key.pdf");
  });
});

describe("time allowed", () => {
  it("gives 1.2 minutes a mark, rounded up to the next 15 minutes", () => {
    expect(defaultDurationMinutes(20)).toBe(30);
    expect(defaultDurationMinutes(50)).toBe(60);
    expect(defaultDurationMinutes(25)).toBe(30);
    expect(defaultDurationMinutes(26)).toBe(45);
    expect(defaultDurationMinutes(75)).toBe(90);
    expect(defaultDurationMinutes(100)).toBe(120);
  });

  it("never goes below 15 minutes, and has no default without a total", () => {
    expect(defaultDurationMinutes(1)).toBe(15);
    expect(defaultDurationMinutes(0.5)).toBe(15);
    expect(defaultDurationMinutes(12.5)).toBe(15);
    expect(defaultDurationMinutes(null)).toBeNull();
  });

  it("prefers the teacher's own time", () => {
    expect(paperDurationMinutes(20, 45)).toBe(45);
    expect(paperDurationMinutes(20, undefined)).toBe(30);
    expect(paperDurationMinutes(null, 60)).toBe(60);
    expect(paperDurationMinutes(null, null)).toBeNull();
  });

  it("writes the time in plain words", () => {
    expect(formatDuration(90)).toBe("1 hour 30 minutes");
    expect(formatDuration(60)).toBe("1 hour");
    expect(formatDuration(120)).toBe("2 hours");
    expect(formatDuration(135)).toBe("2 hours 15 minutes");
    expect(formatDuration(45)).toBe("45 minutes");
    expect(formatDuration(61)).toBe("1 hour 1 minute");
    expect(formatDuration(1)).toBe("1 minute");
  });

  it("offers 15 minutes to 5 hours in steps of 15", () => {
    expect(DURATION_CHOICES[0]).toBe(15);
    expect(DURATION_CHOICES.at(-1)).toBe(300);
    expect(DURATION_CHOICES).toHaveLength(20);
    expect(DURATION_CHOICES.every((minutes) => minutes % 15 === 0)).toBe(true);
  });
});
