import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PaperView } from "@/components/paper/PaperView";
import { ApiError, createAssignment, getAssignmentOutput, regenerateAssignment } from "@/lib/api";
import { STORAGE_KEY, useAssessmentStore } from "@/store/assessment-store";
import { useToastStore } from "@/store/toast-store";
import { makeSummary } from "@/test/factories";

const navigation = vi.hoisted(() => ({ push: vi.fn() }));
const pdf = vi.hoisted(() => ({ downloadPaperPdf: vi.fn(), downloadAnswerKeyPdf: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => navigation, usePathname: () => "/assignments/a1" }));
vi.mock("socket.io-client", async () => (await import("@/test/fake-socket")).socketIoClientMock);
vi.mock("@/lib/paper-pdf", () => pdf);
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getAssignmentOutput: vi.fn(),
  createAssignment: vi.fn(),
  regenerateAssignment: vi.fn()
}));

const outputMock = vi.mocked(getAssignmentOutput);
const createMock = vi.mocked(createAssignment);
const regenerateMock = vi.mocked(regenerateAssignment);

const generatedPaper = {
  sections: [
    {
      title: "Section A: Multiple Choice Questions",
      instructions: "Attempt all questions.",
      questions: [
        { prompt: "The SI unit of current is (a) volt (b) ohm (c) ampere (d) watt", marks: 1, difficulty: "easy" },
        { prompt: "Which material conducts best?", options: ["Rubber", "Copper", "Glass"], marks: 1, difficulty: "Medium" }
      ]
    },
    { name: "Section B", questions: [{ question: "State Ohm's law.", marks: 2, difficulty: "hard" }] }
  ]
};

beforeEach(async () => {
  navigation.push.mockReset();
  regenerateMock.mockReset();
  createMock.mockReset();
  useToastStore.setState({ toast: null });
  useAssessmentStore.setState({
    assignments: [makeSummary({ id: "a1", status: "completed" })],
    notifications: [],
    settings: { schoolName: "" },
    current: null
  });
  await useAssessmentStore.persist.rehydrate();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const showPaper = async (paper: unknown = generatedPaper) => {
  outputMock.mockResolvedValue({ assignmentId: "a1", status: "completed", generatedPaper: paper });
  render(<PaperView assignmentId="a1" />);
  await screen.findByRole("heading", { level: 1 });
};

describe("PaperView", () => {
  it("renders the paper with student lines, numbered questions, difficulty and marks", async () => {
    outputMock.mockResolvedValue({ assignmentId: "a1", status: "completed", generatedPaper });
    render(<PaperView assignmentId="a1" />);

    expect(await screen.findByRole("heading", { level: 1, name: "Electricity and circuits" })).toBeInTheDocument();
    expect(screen.getByText("Questions:").parentElement).toHaveTextContent("Questions: 3");
    expect(screen.getByText("Maximum marks:").parentElement).toHaveTextContent("Maximum marks: 4");
    ["Name", "Roll number", "Section"].forEach((label) => expect(screen.getByText(label)).toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Section A: Multiple Choice Questions" })).toBeInTheDocument();
    expect(screen.getByText("The SI unit of current is")).toBeInTheDocument();
    expect(screen.getByText("ampere")).toBeInTheDocument();
    expect(screen.getByText("Easy")).toBeInTheDocument();
    expect(screen.getByText("Moderate")).toBeInTheDocument();
    expect(screen.getByText("Hard")).toBeInTheDocument();
    // Numbering runs on into the second section.
    expect(screen.getByText("State Ohm's law.").closest("ol")).toHaveAttribute("start", "3");
  });

  it("gives each difficulty badge its own signal-bars icon, hidden from screen readers", async () => {
    await showPaper();

    for (const [label, icon] of [
      ["Easy", "lucide-signal-low"],
      ["Moderate", "lucide-signal-medium"],
      ["Hard", "lucide-signal-high"]
    ]) {
      const badge = screen.getByText(label);
      // The label is unchanged; the icon adds no text.
      expect(badge).toHaveTextContent(new RegExp(`^${label}$`));
      const svg = badge.querySelector("svg");
      expect(svg).toHaveClass(icon);
      expect(svg).toHaveAttribute("aria-hidden", "true");
    }
  });

  describe("school name", () => {
    it("starts from the deployment's default", async () => {
      vi.stubEnv("NEXT_PUBLIC_SCHOOL_NAME", "Delhi Public School, Bokaro Steel City");
      await showPaper();

      expect(screen.getByRole("textbox", { name: "School name" })).toHaveValue("Delhi Public School, Bokaro Steel City");
    });

    it("prefers the name stored in this browser", async () => {
      vi.stubEnv("NEXT_PUBLIC_SCHOOL_NAME", "Delhi Public School, Bokaro Steel City");
      useAssessmentStore.setState({ settings: { schoolName: "St. Xavier's School" } });
      await showPaper();

      expect(screen.getByRole("textbox", { name: "School name" })).toHaveValue("St. Xavier's School");
    });

    it("saves an edited name for every paper", async () => {
      vi.stubEnv("NEXT_PUBLIC_SCHOOL_NAME", "Delhi Public School, Bokaro Steel City");
      const user = userEvent.setup();
      await showPaper();
      const blank = screen.getByRole("textbox", { name: "School name" });

      await user.clear(blank);
      // While the teacher edits, a cleared blank stays empty.
      expect(blank).toHaveValue("");
      await user.type(blank, "Kendriya Vidyalaya{Enter}");

      expect(blank).toHaveValue("Kendriya Vidyalaya");
      expect(blank).not.toHaveFocus();
      expect(useAssessmentStore.getState().settings.schoolName).toBe("Kendriya Vidyalaya");
      expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}").state.settings.schoolName).toBe("Kendriya Vidyalaya");
    });

    it("falls back to the default when cleared", async () => {
      vi.stubEnv("NEXT_PUBLIC_SCHOOL_NAME", "Delhi Public School, Bokaro Steel City");
      useAssessmentStore.setState({ settings: { schoolName: "St. Xavier's School" } });
      const user = userEvent.setup();
      await showPaper();
      const blank = screen.getByRole("textbox", { name: "School name" });

      await user.clear(blank);
      await user.tab();
      expect(blank).toHaveValue("Delhi Public School, Bokaro Steel City");
      expect(useAssessmentStore.getState().settings.schoolName).toBe("");
    });

    it("shows an empty blank when there is no name and no default", async () => {
      vi.stubEnv("NEXT_PUBLIC_SCHOOL_NAME", "");
      await showPaper();
      const blank = screen.getByRole("textbox", { name: "School name" });

      expect(blank).toHaveValue("");
      expect(blank).toHaveAttribute("placeholder", "Your school's name");
    });
  });

  describe("header", () => {
    const marked = (marks: number) => ({ sections: [{ title: "A", questions: [{ prompt: "Q1", marks }] }] });

    it("reads school, title, then subject, class, time allowed, maximum marks and questions", async () => {
      vi.stubEnv("NEXT_PUBLIC_SCHOOL_NAME", "Delhi Public School, Bokaro Steel City");
      useAssessmentStore.setState({ assignments: [makeSummary({ id: "a1", status: "completed", class: "9" })] });
      await showPaper(marked(50));
      const school = screen.getByRole("textbox", { name: "School name" });
      const title = screen.getByRole("heading", { level: 1 });
      const row = title.nextElementSibling as HTMLElement;
      // A select's text is all of its options, so read the chosen one instead.
      const items = Array.from(row.children).map((item) => {
        const select = item.querySelector("select");
        return select ? `Time allowed: ${select.selectedOptions[0].textContent}` : item.textContent;
      });

      expect(school).toHaveValue("Delhi Public School, Bokaro Steel City");
      expect(school.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(title).toHaveTextContent("Electricity and circuits");
      expect(items).toEqual(["Subject: Science", "Class 9", "Time allowed: 1 hour", "Maximum marks: 50", "Questions: 1"]);
    });

    it("labels a class that doesn't name itself", async () => {
      useAssessmentStore.setState({ assignments: [makeSummary({ id: "a1", status: "completed", class: "8th" })] });
      await showPaper();

      expect(screen.getByText("8th").parentElement).toHaveTextContent("Class: 8th");
    });

    it("defaults the time allowed from the marks", async () => {
      await showPaper(marked(20));

      expect(screen.getByRole("combobox", { name: "Time allowed" })).toHaveDisplayValue("30 minutes");
      expect(screen.getByText("Maximum marks:").parentElement).toHaveTextContent("Maximum marks: 20");
    });

    it("keeps the teacher's time allowed for this paper", async () => {
      const user = userEvent.setup();
      await showPaper(marked(20));

      await user.selectOptions(screen.getByRole("combobox", { name: "Time allowed" }), "1 hour 30 minutes");

      expect(screen.getByRole("combobox", { name: "Time allowed" })).toHaveDisplayValue("1 hour 30 minutes");
      expect(useAssessmentStore.getState().assignments[0].durationMinutes).toBe(90);
    });

    it("shows a stored time allowed", async () => {
      useAssessmentStore.setState({ assignments: [makeSummary({ id: "a1", status: "completed", durationMinutes: 135 })] });
      await showPaper(marked(20));

      expect(screen.getByRole("combobox", { name: "Time allowed" })).toHaveDisplayValue("2 hours 15 minutes");
    });

    it("shows no time or maximum marks when the marks are unknown, until the teacher sets a time", async () => {
      const user = userEvent.setup();
      await showPaper({ sections: [{ title: "A", questions: [{ prompt: "Q1", marks: 2 }, { prompt: "Q2" }] }] });
      const time = screen.getByRole("combobox", { name: "Time allowed" });

      expect(time).toHaveDisplayValue("not set");
      expect(screen.queryByText("Maximum marks:")).not.toBeInTheDocument();

      await user.selectOptions(time, "45 minutes");
      expect(time).toHaveDisplayValue("45 minutes");
      expect(screen.queryByRole("option", { name: "not set" })).not.toBeInTheDocument();
    });

    it("shows the default time as text for a paper this browser has no brief for", async () => {
      useAssessmentStore.setState({ assignments: [] });
      await showPaper(marked(20));

      expect(screen.queryByRole("combobox", { name: "Time allowed" })).not.toBeInTheDocument();
      expect(screen.getByText("Time allowed:").parentElement).toHaveTextContent("Time allowed: 30 minutes");
    });
  });

  describe("answer key", () => {
    const answered = {
      sections: [
        {
          title: "Section A",
          questions: [
            { prompt: "The SI unit of current is", options: ["volt", "ampere"], marks: 1, answer: "(b) ampere" },
            { prompt: "Which material conducts best?", marks: 1, correctAnswer: "Copper" }
          ]
        },
        {
          title: "Section B",
          questions: [
            { prompt: "State Ohm's law.", marks: 2 },
            { prompt: "Find the current through 4 Ω at 12 V.", marks: 3, solution: "I = V/R = 12/4 = 3 A" }
          ]
        }
      ]
    };

    it("stays hidden until the teacher asks for it", async () => {
      const user = userEvent.setup();
      await showPaper(answered);
      const toggle = screen.getByRole("button", { name: "Show answer key" });

      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(toggle).toHaveAttribute("aria-controls", "answer-key");
      expect(document.getElementById("answer-key")).toBeEmptyDOMElement();
      ["(b) ampere", "Copper", "I = V/R = 12/4 = 3 A"].forEach((answer) => expect(screen.queryByText(answer)).not.toBeInTheDocument());

      await user.click(toggle);

      expect(screen.getByRole("button", { name: "Hide answer key" })).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByRole("heading", { level: 2, name: "Answer key" })).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Hide answer key" }));
      expect(screen.queryByRole("heading", { name: "Answer key" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Show answer key" })).toHaveAttribute("aria-expanded", "false");
    });

    it("groups answers by section, numbered like the questions, without the questions", async () => {
      const user = userEvent.setup();
      await showPaper(answered);
      await user.click(screen.getByRole("button", { name: "Show answer key" }));
      const key = document.getElementById("answer-key") as HTMLElement;

      expect(Array.from(key.querySelectorAll("h3")).map((heading) => heading.textContent)).toEqual(["Section A", "Section B"]);
      const lists = Array.from(key.querySelectorAll("ol"));
      expect(lists.map((list) => list.getAttribute("start"))).toEqual(["1", "3"]);
      expect(lists.map((list) => Array.from(list.children).map((item) => item.textContent))).toEqual([
        ["(b) ampere", "Copper"],
        ["No answer given", "I = V/R = 12/4 = 3 A"]
      ]);
      expect(key).not.toHaveTextContent("State Ohm's law.");
    });

    it("downloads the answer key as its own PDF once it is shown", async () => {
      vi.stubEnv("NEXT_PUBLIC_SCHOOL_NAME", "Delhi Public School, Bokaro Steel City");
      pdf.downloadAnswerKeyPdf.mockResolvedValue(undefined);
      const user = userEvent.setup();
      await showPaper(answered);

      expect(screen.queryByRole("button", { name: "Download answer key" })).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Show answer key" }));
      await user.click(screen.getByRole("button", { name: "Download answer key" }));

      expect(pdf.downloadAnswerKeyPdf).toHaveBeenCalledTimes(1);
      expect(pdf.downloadPaperPdf).not.toHaveBeenCalled();
      const [paper, meta] = pdf.downloadAnswerKeyPdf.mock.calls[0];
      expect(paper.hasAnswers).toBe(true);
      expect(paper.sections.flatMap((section: { questions: { answer: string | null }[] }) => section.questions.map((q) => q.answer))).toEqual([
        "(b) ampere",
        "Copper",
        null,
        "I = V/R = 12/4 = 3 A"
      ]);
      expect(meta).toEqual({
        title: "Electricity and circuits",
        subject: "Science",
        className: "Grade 8",
        schoolName: "Delhi Public School, Bokaro Steel City",
        durationMinutes: 15
      });
      // Download PDF stays the question paper's own action.
      expect(screen.getByRole("button", { name: "Download PDF" })).toHaveClass("btn-primary");
      expect(screen.getByRole("button", { name: "Download answer key" })).toHaveClass("btn-ghost");
    });

    it("explains when the paper came without answers", async () => {
      await showPaper();

      expect(screen.getByText("This paper came without answers. Regenerate it to get an answer key.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Show answer key" })).not.toBeInTheDocument();
    });
  });

  it("downloads the PDF", async () => {
    outputMock.mockResolvedValue({ assignmentId: "a1", status: "completed", generatedPaper });
    pdf.downloadPaperPdf.mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<PaperView assignmentId="a1" />);

    await user.click(await screen.findByRole("button", { name: "Download PDF" }));

    expect(pdf.downloadPaperPdf).toHaveBeenCalledTimes(1);
    expect(pdf.downloadPaperPdf.mock.calls[0][1]).toEqual({
      title: "Electricity and circuits",
      subject: "Science",
      className: "Grade 8",
      schoolName: "",
      durationMinutes: 15
    });
  });

  it("puts the school and the teacher's time on the PDF", async () => {
    vi.stubEnv("NEXT_PUBLIC_SCHOOL_NAME", "Delhi Public School, Bokaro Steel City");
    useAssessmentStore.setState({
      assignments: [makeSummary({ id: "a1", status: "completed", class: "9", durationMinutes: 120 })],
      settings: { schoolName: "St. Xavier's School" }
    });
    pdf.downloadPaperPdf.mockResolvedValue(undefined);
    const user = userEvent.setup();
    await showPaper();

    await user.click(screen.getByRole("button", { name: "Download PDF" }));

    expect(pdf.downloadPaperPdf.mock.calls[0][1]).toMatchObject({
      className: "Class 9",
      schoolName: "St. Xavier's School",
      durationMinutes: 120
    });
  });

  describe("regenerate", () => {
    it("writes the same paper again: the endpoint, a restart in the store, then its progress page", async () => {
      useAssessmentStore.setState({
        assignments: [
          makeSummary({
            id: "a1",
            status: "completed",
            runId: "j1",
            fileName: "notes.pdf",
            finishedAt: "2030-01-01T09:01:00.000Z",
            durationMinutes: 60
          })
        ]
      });
      let finish: (value: { assignmentId: string; jobId: string }) => void = () => {};
      regenerateMock.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      const user = userEvent.setup();
      await showPaper();

      expect(screen.getByRole("link", { name: "Edit brief" })).toHaveAttribute("href", "/assignments/new?from=a1");
      await user.click(screen.getByRole("button", { name: "Regenerate" }));

      // In flight: the button waits with a spinner.
      expect(screen.getByRole("button", { name: "Regenerate" })).toBeDisabled();
      finish({ assignmentId: "a1", jobId: "j2" });

      await vi.waitFor(() => expect(navigation.push).toHaveBeenCalledWith("/assignments/a1/status"));
      expect(regenerateMock).toHaveBeenCalledWith("a1");
      // A file and the stored brief no longer matter: no new paper, no form.
      expect(createMock).not.toHaveBeenCalled();
      const [summary] = useAssessmentStore.getState().assignments;
      expect(useAssessmentStore.getState().assignments).toHaveLength(1);
      expect(summary).toMatchObject({ id: "a1", status: "pending", runId: "j2", durationMinutes: 60 });
      expect(summary.finishedAt).toBeUndefined();
    });

    it.each([
      ["a paper that is still being written", new ApiError(409, "This paper is still being written"), "This paper is still being written"],
      ["no connection", new ApiError(0, "offline"), "Could not reach the server. Check your connection and try again."]
    ])("shows a toast and stays put on %s", async (_case, error, message) => {
      regenerateMock.mockRejectedValue(error);
      const user = userEvent.setup();
      await showPaper();

      await user.click(screen.getByRole("button", { name: "Regenerate" }));

      await vi.waitFor(() => expect(useToastStore.getState().toast?.message).toBe(message));
      expect(navigation.push).not.toHaveBeenCalled();
      expect(useAssessmentStore.getState().assignments[0].status).toBe("completed");
      expect(screen.getByRole("button", { name: "Regenerate" })).toBeEnabled();
    });

    it("is offered for a paper this browser has no brief for, and leaves the list alone", async () => {
      useAssessmentStore.setState({ assignments: [] });
      regenerateMock.mockResolvedValue({ assignmentId: "a1", jobId: "j2" });
      const user = userEvent.setup();
      await showPaper();

      expect(screen.queryByRole("link", { name: "Edit brief" })).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Regenerate" }));

      await vi.waitFor(() => expect(navigation.push).toHaveBeenCalledWith("/assignments/a1/status"));
      expect(useAssessmentStore.getState().assignments).toEqual([]);
    });
  });

  it("points to progress when the paper isn't ready", async () => {
    outputMock.mockResolvedValue({ assignmentId: "a1", status: "processing", generatedPaper: {} });
    render(<PaperView assignmentId="a1" />);

    expect(await screen.findByRole("heading", { name: "This paper is still being written" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See progress" })).toHaveAttribute("href", "/assignments/a1/status");
  });

  it("explains an answer it can't show and offers Regenerate", async () => {
    outputMock.mockResolvedValue({ assignmentId: "a1", status: "completed", generatedPaper: { sections: [] } });
    render(<PaperView assignmentId="a1" />);

    expect(await screen.findByRole("heading", { name: /can't show/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Regenerate" })).toBeInTheDocument();
  });

  it("shows not found and load errors", async () => {
    outputMock.mockRejectedValueOnce(new ApiError(404, "Assignment not found"));
    const { unmount } = render(<PaperView assignmentId="missing" />);
    expect(await screen.findByRole("heading", { name: "Paper not found" })).toBeInTheDocument();
    unmount();

    outputMock.mockRejectedValueOnce(new ApiError(0, "offline"));
    outputMock.mockResolvedValueOnce({ assignmentId: "a1", status: "completed", generatedPaper });
    const user = userEvent.setup();
    render(<PaperView assignmentId="a1" />);
    expect(await screen.findByRole("heading", { name: "Couldn't load the paper" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Electricity and circuits" })).toBeInTheDocument();
  });
});
