import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PaperView } from "@/components/paper/PaperView";
import { ApiError, createAssignment, getAssignmentOutput } from "@/lib/api";
import { useAssessmentStore } from "@/store/assessment-store";
import { makeSummary } from "@/test/factories";

const navigation = vi.hoisted(() => ({ push: vi.fn() }));
const pdf = vi.hoisted(() => ({ downloadPaperPdf: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => navigation, usePathname: () => "/assignments/a1" }));
vi.mock("socket.io-client", async () => (await import("@/test/fake-socket")).socketIoClientMock);
vi.mock("@/lib/paper-pdf", () => pdf);
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getAssignmentOutput: vi.fn(),
  createAssignment: vi.fn()
}));

const outputMock = vi.mocked(getAssignmentOutput);
const createMock = vi.mocked(createAssignment);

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
  useAssessmentStore.setState({
    assignments: [makeSummary({ id: "a1", status: "completed" })],
    notifications: [],
    current: null
  });
  await useAssessmentStore.persist.rehydrate();
});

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

  it("downloads the PDF", async () => {
    outputMock.mockResolvedValue({ assignmentId: "a1", status: "completed", generatedPaper });
    pdf.downloadPaperPdf.mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<PaperView assignmentId="a1" />);

    await user.click(await screen.findByRole("button", { name: "Download PDF" }));

    expect(pdf.downloadPaperPdf).toHaveBeenCalledTimes(1);
    expect(pdf.downloadPaperPdf.mock.calls[0][1]).toEqual({ title: "Electricity and circuits", subject: "Science", className: "Grade 8" });
  });

  it("regenerates from the stored brief and offers Edit brief", async () => {
    outputMock.mockResolvedValue({ assignmentId: "a1", status: "completed", generatedPaper });
    createMock.mockResolvedValue({ assignmentId: "a2", jobId: "j2" });
    const user = userEvent.setup();
    render(<PaperView assignmentId="a1" />);

    expect(await screen.findByRole("link", { name: "Edit brief" })).toHaveAttribute("href", "/assignments/new?from=a1");
    await user.click(screen.getByRole("button", { name: "Regenerate" }));

    expect(createMock).toHaveBeenCalledTimes(1);
    expect(navigation.push).toHaveBeenCalledWith("/assignments/a2/status");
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
