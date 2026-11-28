import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RunView, STATUS_POLL_MS } from "@/components/run/RunView";
import { ApiError, createAssignment, getAssignmentStatus, regenerateAssignment } from "@/lib/api";
import { useAssessmentStore } from "@/store/assessment-store";
import { fakeSocket } from "@/test/fake-socket";
import { makeSummary } from "@/test/factories";
import type { AssignmentStatusResponse } from "@/types/assignment";

const navigation = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => navigation, usePathname: () => "/assignments/a1/status" }));
vi.mock("socket.io-client", async () => (await import("@/test/fake-socket")).socketIoClientMock);
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getAssignmentStatus: vi.fn(),
  createAssignment: vi.fn(),
  regenerateAssignment: vi.fn()
}));

const statusMock = vi.mocked(getAssignmentStatus);
const createMock = vi.mocked(createAssignment);
const regenerateMock = vi.mocked(regenerateAssignment);

const respond = (overrides: Partial<AssignmentStatusResponse>) =>
  statusMock.mockResolvedValue({ assignmentId: "a1", status: "pending", progress: 0, message: "", error: "", ...overrides });

/** Lets the polling timers run, and the status requests they start settle. */
const elapse = (ms: number) =>
  act(async () => {
    vi.advanceTimersByTime(ms);
  });

function setVisibility(state: DocumentVisibilityState) {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

beforeEach(async () => {
  fakeSocket.reset();
  navigation.push.mockReset();
  navigation.replace.mockReset();
  createMock.mockReset();
  regenerateMock.mockReset();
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
    // Nothing to measure yet: the bar is indeterminate.
    expect(screen.getByRole("progressbar", { name: "Waiting in the queue" })).not.toHaveAttribute("aria-valuenow");
  });

  it("shows progress while writing", async () => {
    respond({ status: "processing", progress: 10, message: "Reading the brief" });
    render(<RunView assignmentId="a1" />);

    const bar = await screen.findByRole("progressbar", { name: "Writing progress" });
    expect(bar).toHaveAttribute("aria-valuenow", "10");
    expect(screen.getByText("10% done")).toBeInTheDocument();
    expect(screen.getByText("Reading the brief")).toBeInTheDocument();
    expect(screen.getByText(/leave this page/)).toBeInTheDocument();
  });

  it("moves the progress bar when the worker reports a stage", async () => {
    respond({ status: "processing", progress: 25, message: "Writing questions" });
    render(<RunView assignmentId="a1" />);
    const bar = await screen.findByRole("progressbar", { name: "Writing progress" });
    expect(bar).toHaveAttribute("aria-valuenow", "25");

    act(() =>
      fakeSocket.trigger("jobProgress", {
        assignmentId: "a1",
        status: "processing",
        progress: 80,
        message: "Checking the paper",
        error: ""
      })
    );

    expect(screen.getByRole("progressbar", { name: "Writing progress" })).toHaveAttribute("aria-valuenow", "80");
    expect(screen.getByText("Checking the paper")).toBeInTheDocument();
    expect(screen.getByText("80% done")).toBeInTheDocument();
  });

  it("starts writing when the worker reports it on a queued paper", async () => {
    respond({ status: "pending" });
    render(<RunView assignmentId="a1" />);
    await screen.findByText("Writing starts in a moment.");

    act(() =>
      fakeSocket.trigger("jobProgress", {
        assignmentId: "a1",
        status: "processing",
        progress: 10,
        message: "Reading the brief",
        error: ""
      })
    );

    expect(screen.getByRole("progressbar", { name: "Writing progress" })).toHaveAttribute("aria-valuenow", "10");
    expect(screen.queryByRole("progressbar", { name: "Waiting in the queue" })).not.toBeInTheDocument();
  });

  it("shows the shape of the paper while it is being written", async () => {
    respond({ status: "processing", progress: 25, message: "Writing questions" });
    render(<RunView assignmentId="a1" />);

    expect(await screen.findByText("Your question paper is being generated by AI…")).toBeInTheDocument();
    expect(screen.getByText("You can leave this page. The bell tells you when it's done.")).toBeInTheDocument();
    const skeleton = screen.getByTestId("paper-skeleton");
    expect(skeleton).toHaveAttribute("aria-hidden", "true");
    expect(skeleton).toHaveClass("animate-pulse");
    expect(skeleton).toHaveTextContent("NameRoll numberSection");
  });

  it("goes to the finished paper when the socket reports it, once, with replace", async () => {
    respond({ status: "processing", progress: 25 });
    render(<RunView assignmentId="a1" />);
    await screen.findByRole("progressbar");

    act(() => fakeSocket.trigger("jobCompleted", { assignmentId: "a1", output: {} }));

    expect(navigation.replace).toHaveBeenCalledWith("/assignments/a1");
    expect(screen.getByText("Opening the paper…")).toBeInTheDocument();
    expect(screen.queryByTestId("paper-skeleton")).not.toBeInTheDocument();

    act(() => fakeSocket.trigger("jobCompleted", { assignmentId: "a1", output: {} }));
    expect(navigation.replace).toHaveBeenCalledTimes(1);
    expect(navigation.push).not.toHaveBeenCalled();
  });

  it("goes to the finished paper when a status check finds it done", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    respond({ status: "processing", progress: 80, message: "Checking the paper" });
    render(<RunView assignmentId="a1" />);
    await screen.findByText("Checking the paper");
    expect(navigation.replace).not.toHaveBeenCalled();

    respond({ status: "completed", progress: 100 });
    await elapse(STATUS_POLL_MS);

    expect(navigation.replace).toHaveBeenCalledTimes(1);
    expect(navigation.replace).toHaveBeenCalledWith("/assignments/a1");
  });

  it("goes straight to the paper when it was already finished", async () => {
    respond({ status: "completed", progress: 100 });
    render(<RunView assignmentId="a1" />);

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/assignments/a1"));
    expect(navigation.replace).toHaveBeenCalledTimes(1);
  });

  it("stays on the page with the reason when writing fails", async () => {
    respond({ status: "processing", progress: 25 });
    render(<RunView assignmentId="a1" />);
    await screen.findByRole("progressbar");

    act(() => fakeSocket.trigger("jobFailed", { assignmentId: "a1", error: "OpenRouter request failed with 402" }));

    expect(screen.getByText("Writing stopped")).toBeInTheDocument();
    // The failed step's dot is filled red, so its white × shows.
    const dot = screen.getByText("Writing stopped").closest("li")?.querySelector("span[aria-hidden]");
    expect(dot).toHaveClass("bg-bad");
    expect(dot).not.toHaveClass("bg-surface");
    expect(
      screen.getByText("The AI service account has run out of credit. Whoever runs Prashna needs to add credit, then try again.")
    ).toBeInTheDocument();
    expect(screen.getByText("Details: OpenRouter request failed with 402")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Edit brief" })).toBeInTheDocument();
    expect(screen.queryByTestId("paper-skeleton")).not.toBeInTheDocument();
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it("shows the failure and tries the same paper again on Try again", async () => {
    respond({ status: "failed", progress: 100, error: "OpenRouter request failed with 429" });
    regenerateMock.mockResolvedValue({ assignmentId: "a1", jobId: "job-2" });
    const user = userEvent.setup();
    render(<RunView assignmentId="a1" />);

    expect(await screen.findByText("Writing stopped")).toBeInTheDocument();
    expect(screen.getByText("The AI service is busy right now. Try again in a minute.")).toBeInTheDocument();
    expect(screen.getByText("Details: OpenRouter request failed with 429")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Edit brief" })).toHaveAttribute("href", "/assignments/new?from=a1");
    expect(navigation.replace).not.toHaveBeenCalled();

    respond({ status: "pending", message: "Generation job queued" });
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(regenerateMock).toHaveBeenCalledWith("a1");
    expect(createMock).not.toHaveBeenCalled();
    // The same paper, on the same page: back in the queue, with the skeleton again.
    expect(await screen.findByText("Writing starts in a moment.")).toBeInTheDocument();
    expect(screen.queryByText("Writing stopped")).not.toBeInTheDocument();
    expect(screen.getByTestId("paper-skeleton")).toBeInTheDocument();
    expect(navigation.push).not.toHaveBeenCalled();
    expect(useAssessmentStore.getState().assignments).toEqual([
      expect.objectContaining({ id: "a1", status: "pending", runId: "job-2" })
    ]);
  });

  it("tries a paper with an attached file again directly, without the form", async () => {
    useAssessmentStore.setState({ assignments: [makeSummary({ id: "a1", fileName: "notes.pdf", status: "failed" })] });
    respond({ status: "failed", error: "boom" });
    regenerateMock.mockResolvedValue({ assignmentId: "a1", jobId: "job-2" });
    const user = userEvent.setup();
    render(<RunView assignmentId="a1" />);

    await user.click(await screen.findByRole("button", { name: "Try again" }));

    expect(regenerateMock).toHaveBeenCalledWith("a1");
    expect(createMock).not.toHaveBeenCalled();
    expect(navigation.push).not.toHaveBeenCalled();
  });

  it("offers Try again for a failed paper this browser has no brief for", async () => {
    useAssessmentStore.setState({ assignments: [] });
    respond({ status: "failed", error: "boom" });
    regenerateMock.mockRejectedValue(new ApiError(409, "This paper is still being written"));
    const user = userEvent.setup();
    render(<RunView assignmentId="a1" />);

    await user.click(await screen.findByRole("button", { name: "Try again" }));

    expect(regenerateMock).toHaveBeenCalledWith("a1");
    expect(screen.getByRole("link", { name: "Start a new paper" })).toHaveAttribute("href", "/assignments/new");
    expect(screen.getByText("Writing stopped")).toBeInTheDocument();
  });

  it("lands on the paper again when a regenerated run completes", async () => {
    respond({ status: "processing", progress: 25 });
    render(<RunView assignmentId="a1" />);
    await screen.findByRole("progressbar");

    act(() => fakeSocket.trigger("jobCompleted", { assignmentId: "a1", output: {} }));
    expect(navigation.replace).toHaveBeenCalledTimes(1);

    // Regenerated while this page is still mounted: a new run of the same id.
    act(() => useAssessmentStore.getState().restartAssignment("a1", "job-2"));
    expect(screen.getByText("Writing starts in a moment.")).toBeInTheDocument();
    act(() =>
      fakeSocket.trigger("jobProgress", { assignmentId: "a1", status: "processing", progress: 25, message: "Writing questions", error: "" })
    );
    act(() => fakeSocket.trigger("jobCompleted", { assignmentId: "a1", output: {} }));

    expect(navigation.replace).toHaveBeenCalledTimes(2);
    expect(navigation.replace).toHaveBeenLastCalledWith("/assignments/a1");
  });

  it("lands on the paper after a regenerate from the paper page (a fresh mount)", async () => {
    useAssessmentStore.setState({ assignments: [makeSummary({ id: "a1", status: "completed", runId: "job-1" })] });
    useAssessmentStore.getState().restartAssignment("a1", "job-2");
    respond({ status: "pending", message: "Generation job queued" });
    render(<RunView assignmentId="a1" />);

    expect(await screen.findByText("Writing starts in a moment.")).toBeInTheDocument();
    expect(screen.getByTestId("paper-skeleton")).toBeInTheDocument();
    expect(navigation.replace).not.toHaveBeenCalled();

    act(() => fakeSocket.trigger("jobCompleted", { assignmentId: "a1", output: {} }));

    expect(navigation.replace).toHaveBeenCalledWith("/assignments/a1");
    expect(useAssessmentStore.getState().notifications.map((item) => item.id)).toEqual(["a1:job-2:completed"]);
  });

  it("reads a bare class number as a class in the brief", async () => {
    useAssessmentStore.setState({ assignments: [makeSummary({ id: "a1", subject: "Mathematics", topic: "Geometry", class: "9" })] });
    respond({ status: "pending" });
    render(<RunView assignmentId="a1" />);

    expect(await screen.findByText(/Write a Mathematics paper on Geometry for Class 9, due by/)).toBeInTheDocument();
  });

  it("re-checks the status while writing and explains a retry", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    respond({ status: "processing", progress: 25, message: "Writing questions" });
    render(<RunView assignmentId="a1" />);
    await screen.findByText("Writing questions", { selector: "span" });
    const callsBefore = statusMock.mock.calls.length;

    respond({
      status: "processing",
      progress: 25,
      message: "Trying again in 15 s. Attempt 2 of 3.",
      error: "OpenRouter request failed with 429"
    });
    await elapse(STATUS_POLL_MS);

    expect(statusMock.mock.calls.length).toBeGreaterThan(callsBefore);
    expect(
      await screen.findByText("The AI service is busy right now. Trying again in 15 s. Attempt 2 of 3.")
    ).toBeInTheDocument();
  });

  it("polls every 2 seconds while writing and stops once the paper is ready", async () => {
    expect(STATUS_POLL_MS).toBe(2000);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    respond({ status: "pending" });
    render(<RunView assignmentId="a1" />);
    await screen.findByText("Writing starts in a moment.");
    const callsBefore = statusMock.mock.calls.length;

    await elapse(STATUS_POLL_MS - 100);
    expect(statusMock).toHaveBeenCalledTimes(callsBefore);
    await elapse(100);
    expect(statusMock).toHaveBeenCalledTimes(callsBefore + 1);
    respond({ status: "processing", progress: 25, message: "Writing questions" });
    await elapse(STATUS_POLL_MS);
    expect(statusMock).toHaveBeenCalledTimes(callsBefore + 2);

    respond({ status: "completed", progress: 100 });
    await elapse(STATUS_POLL_MS);
    expect(statusMock).toHaveBeenCalledTimes(callsBefore + 3);
    expect(navigation.replace).toHaveBeenCalledWith("/assignments/a1");

    await elapse(STATUS_POLL_MS * 3);
    expect(statusMock).toHaveBeenCalledTimes(callsBefore + 3);
  });

  it("doesn't poll a paper that is already finished", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    respond({ status: "failed", progress: 100, error: "boom" });
    render(<RunView assignmentId="a1" />);
    await screen.findByText("Writing stopped");
    const callsBefore = statusMock.mock.calls.length;

    await elapse(STATUS_POLL_MS * 3);

    expect(statusMock).toHaveBeenCalledTimes(callsBefore);
  });

  it("pauses polling while the tab is hidden and checks at once when it is back", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    respond({ status: "processing", progress: 25, message: "Writing questions" });
    render(<RunView assignmentId="a1" />);
    await screen.findByRole("progressbar", { name: "Writing progress" });
    const callsBefore = statusMock.mock.calls.length;

    setVisibility("hidden");
    await elapse(STATUS_POLL_MS * 3);
    expect(statusMock).toHaveBeenCalledTimes(callsBefore);

    respond({ status: "processing", progress: 80, message: "Checking the paper" });
    setVisibility("visible");
    expect(statusMock).toHaveBeenCalledTimes(callsBefore + 1);
    expect(await screen.findByText("Checking the paper")).toBeInTheDocument();

    await elapse(STATUS_POLL_MS);
    expect(statusMock).toHaveBeenCalledTimes(callsBefore + 2);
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
