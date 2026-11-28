import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { AssignmentStatusView } from "@/components/assignments/AssignmentStatusView";
import { ApiError, getAssignmentStatus } from "@/lib/api";
import { useAssessmentStore } from "@/store/assessment-store";
import { fakeSocket } from "@/test/fake-socket";
import type { AssignmentStatusResponse } from "@/types/assignment";

vi.mock("socket.io-client", async () => (await import("@/test/fake-socket")).socketIoClientMock);
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getAssignmentStatus: vi.fn()
}));

const statusMock = vi.mocked(getAssignmentStatus);

const respond = (overrides: Partial<AssignmentStatusResponse>) =>
  statusMock.mockResolvedValue({
    assignmentId: "a1",
    status: "pending",
    progress: 0,
    message: "",
    error: "",
    ...overrides
  });

beforeEach(() => {
  fakeSocket.reset();
  useAssessmentStore.setState({
    current: null,
    assignments: [
      {
        id: "a1",
        title: "Science Grade 8 Assignment",
        subject: "Science",
        class: "Grade 8",
        dueDate: "2030-06-21",
        createdAt: "2030-06-01T08:00:00.000Z",
        status: "pending"
      }
    ]
  });
});

describe("AssignmentStatusView", () => {
  it("shows the assignment and a queued state", async () => {
    respond({ status: "pending", message: "Generation job queued" });
    render(<AssignmentStatusView assignmentId="a1" />);

    expect(await screen.findByText("Queued…")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Science Grade 8 Assignment" })).toBeInTheDocument();
    expect(screen.getByText(/Due 21-06-2030/)).toBeInTheDocument();
    expect(fakeSocket.joins.map((join) => join.assignmentId)).toEqual(["a1"]);
  });

  it("shows a progress bar while processing", async () => {
    respond({ status: "processing", progress: 25, message: "Generating question paper" });
    render(<AssignmentStatusView assignmentId="a1" />);

    const bar = await screen.findByRole("progressbar", { name: "Generation progress" });
    expect(bar).toHaveAttribute("aria-valuenow", "25");
    expect(screen.getByText("25%")).toBeInTheDocument();
    expect(screen.getByText("Generating question paper")).toBeInTheDocument();
  });

  it("switches to completed when the socket reports it", async () => {
    respond({ status: "processing", progress: 25 });
    render(<AssignmentStatusView assignmentId="a1" />);
    await screen.findByRole("progressbar");

    act(() => fakeSocket.trigger("jobCompleted", { assignmentId: "a1", output: {} }));

    expect(await screen.findByText("Your question paper is ready")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view question paper/i })).toHaveAttribute(
      "href",
      "/assignments/a1"
    );
  });

  it("shows the completed state from /status", async () => {
    respond({ status: "completed", progress: 100 });
    render(<AssignmentStatusView assignmentId="a1" />);

    expect(await screen.findByRole("link", { name: /view question paper/i })).toBeInTheDocument();
  });

  it("shows the failure with a retry link", async () => {
    respond({ status: "failed", progress: 100, error: "OpenRouter request failed (429)" });
    render(<AssignmentStatusView assignmentId="a1" />);

    expect(await screen.findByText("Generation failed")).toBeInTheDocument();
    expect(screen.getByText("OpenRouter request failed (429)")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /try again/i })).toHaveAttribute("href", "/assignments/new");
  });

  it("shows not found for an unknown assignment", async () => {
    statusMock.mockRejectedValue(new ApiError(404, "Assignment not found"));
    render(<AssignmentStatusView assignmentId="unknown" />);

    expect(await screen.findByRole("heading", { name: "Assignment not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /back to assignments/i })).toHaveAttribute("href", "/assignments");
  });

  it("stops watching on unmount", async () => {
    respond({ status: "pending" });
    const { unmount } = render(<AssignmentStatusView assignmentId="a1" />);
    await screen.findByText("Queued…");

    unmount();

    expect(useAssessmentStore.getState().current).toBeNull();
  });
});
