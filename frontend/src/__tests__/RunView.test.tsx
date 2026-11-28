import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RunView, STATUS_POLL_MS } from "@/components/run/RunView";
import { ApiError, createAssignment, getAssignmentStatus } from "@/lib/api";
import { useAssessmentStore } from "@/store/assessment-store";
import { fakeSocket } from "@/test/fake-socket";
import { makeSummary } from "@/test/factories";
import type { AssignmentStatusResponse } from "@/types/assignment";

const navigation = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => navigation, usePathname: () => "/assignments/a1/status" }));
vi.mock("socket.io-client", async () => (await import("@/test/fake-socket")).socketIoClientMock);
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getAssignmentStatus: vi.fn(),
  createAssignment: vi.fn()
}));

const statusMock = vi.mocked(getAssignmentStatus);
const createMock = vi.mocked(createAssignment);

const respond = (overrides: Partial<AssignmentStatusResponse>) =>
  statusMock.mockResolvedValue({ assignmentId: "a1", status: "pending", progress: 0, message: "", error: "", ...overrides });

beforeEach(async () => {
  fakeSocket.reset();
  navigation.push.mockReset();
  useAssessmentStore.setState({
    current: null,
    notifications: [],
    assignments: [makeSummary({ id: "a1", instructions: "One hour paper" })]
  });
  await useAssessmentStore.persist.rehydrate();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("RunView", () => {
  it("shows the brief and a queued run", async () => {
    respond({ status: "pending" });
    render(<RunView assignmentId="a1" />);

    expect(await screen.findByText("Writing starts in a moment.")).toBeInTheDocument();
    expect(screen.getByText(/Write a Science paper on Electricity and circuits for Grade 8, due by/)).toBeInTheDocument();
    expect(screen.getByText(/10 multiple choice, 5 short answer\. 15 questions, 20 marks\./)).toBeInTheDocument();
    expect(screen.getByText(/One hour paper/)).toBeInTheDocument();
    expect(screen.getByText("In the queue")).toBeInTheDocument();
    expect(fakeSocket.joins.map((join) => join.assignmentId)).toContain("a1");
  });

  it("shows progress while writing", async () => {
    respond({ status: "processing", progress: 25, message: "Generating question paper" });
    render(<RunView assignmentId="a1" />);

    const bar = await screen.findByRole("progressbar", { name: "Writing progress" });
    expect(bar).toHaveAttribute("aria-valuenow", "25");
    expect(screen.getByText("25% done")).toBeInTheDocument();
    expect(screen.getByText("Generating question paper")).toBeInTheDocument();
    expect(screen.getByText(/leave this page/)).toBeInTheDocument();
  });

  it("switches to ready when the socket reports it", async () => {
    respond({ status: "processing", progress: 25 });
    render(<RunView assignmentId="a1" />);
    await screen.findByRole("progressbar");

    act(() => fakeSocket.trigger("jobCompleted", { assignmentId: "a1", output: {} }));

    expect(await screen.findByRole("link", { name: "Open paper" })).toHaveAttribute("href", "/assignments/a1");
    expect(screen.getByRole("button", { name: "Write another version" })).toBeInTheDocument();
  });

  it("shows the failure and resubmits the brief on Try again", async () => {
    respond({ status: "failed", progress: 100, error: "OpenRouter request failed with 429" });
    createMock.mockResolvedValue({ assignmentId: "b2", jobId: "job-2" });
    const user = userEvent.setup();
    render(<RunView assignmentId="a1" />);

    expect(await screen.findByText("Writing stopped")).toBeInTheDocument();
    expect(screen.getByText("The AI service is busy right now. Try again in a minute.")).toBeInTheDocument();
    expect(screen.getByText("Details: OpenRouter request failed with 429")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Edit brief" })).toHaveAttribute("href", "/assignments/new?from=a1");

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(createMock).toHaveBeenCalledTimes(1);
    expect(createMock.mock.calls[0][0].get("title")).toBe("Electricity and circuits");
    expect(navigation.push).toHaveBeenCalledWith("/assignments/b2/status");
    expect(useAssessmentStore.getState().assignments[0]).toMatchObject({ id: "b2", status: "pending" });
  });

  it("opens the form instead of resubmitting when the brief had a file", async () => {
    useAssessmentStore.setState({ assignments: [makeSummary({ id: "a1", fileName: "notes.pdf" })] });
    respond({ status: "failed", error: "boom" });
    const user = userEvent.setup();
    render(<RunView assignmentId="a1" />);

    await user.click(await screen.findByRole("button", { name: "Try again" }));

    expect(createMock).not.toHaveBeenCalled();
    expect(navigation.push).toHaveBeenCalledWith("/assignments/new?from=a1");
  });

  it("reads a bare class number as a class in the brief", async () => {
    useAssessmentStore.setState({ assignments: [makeSummary({ id: "a1", subject: "Mathematics", topic: "Geometry", class: "9" })] });
    respond({ status: "pending" });
    render(<RunView assignmentId="a1" />);

    expect(await screen.findByText(/Write a Mathematics paper on Geometry for Class 9, due by/)).toBeInTheDocument();
  });

  it("re-checks the status while writing and explains a retry", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    respond({ status: "processing", progress: 25, message: "Generating question paper" });
    render(<RunView assignmentId="a1" />);
    await screen.findByText("Generating question paper");
    const callsBefore = statusMock.mock.calls.length;

    respond({
      status: "processing",
      progress: 25,
      message: "Trying again in 15 s. Attempt 2 of 3.",
      error: "OpenRouter request failed with 429"
    });
    await act(async () => {
      vi.advanceTimersByTime(STATUS_POLL_MS);
    });

    expect(statusMock.mock.calls.length).toBeGreaterThan(callsBefore);
    expect(
      await screen.findByText("The AI service is busy right now. Trying again in 15 s. Attempt 2 of 3.")
    ).toBeInTheDocument();
  });

  it("stops re-checking once the paper is ready", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    respond({ status: "completed", progress: 100 });
    render(<RunView assignmentId="a1" />);
    await screen.findByRole("link", { name: "Open paper" });
    const callsBefore = statusMock.mock.calls.length;

    await act(async () => {
      vi.advanceTimersByTime(STATUS_POLL_MS * 2);
    });

    expect(statusMock.mock.calls.length).toBe(callsBefore);
  });

  it("shows not found for an unknown paper", async () => {
    statusMock.mockRejectedValue(new ApiError(404, "Assignment not found"));
    render(<RunView assignmentId="unknown" />);

    expect(await screen.findByRole("heading", { name: "Paper not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to papers" })).toHaveAttribute("href", "/assignments");
  });

  it("offers to check again when the status can't be loaded", async () => {
    statusMock.mockRejectedValueOnce(new ApiError(0, "Could not reach the server."));
    const user = userEvent.setup();
    render(<RunView assignmentId="a1" />);

    expect(await screen.findByText("Couldn't check on the paper.")).toBeInTheDocument();
    respond({ status: "processing", progress: 25 });
    await user.click(screen.getByRole("button", { name: "Check again" }));
    expect(await screen.findByRole("progressbar")).toBeInTheDocument();
  });

  it("stops watching on unmount", async () => {
    respond({ status: "pending" });
    const { unmount } = render(<RunView assignmentId="a1" />);
    await screen.findByText("Writing starts in a moment.");

    unmount();

    expect(useAssessmentStore.getState().current).toBeNull();
  });
});
