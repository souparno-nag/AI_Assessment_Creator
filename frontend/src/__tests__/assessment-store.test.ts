import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSocket } from "@/test/fake-socket";
import { ApiError, getAssignmentStatus } from "@/lib/api";
import { useAssessmentStore } from "@/store/assessment-store";
import type { AssignmentSummary } from "@/types/assignment";

vi.mock("socket.io-client", async () => (await import("@/test/fake-socket")).socketIoClientMock);
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getAssignmentStatus: vi.fn()
}));

const statusMock = vi.mocked(getAssignmentStatus);

const summary = (id: string, overrides: Partial<AssignmentSummary> = {}): AssignmentSummary => ({
  id,
  title: `Assignment ${id}`,
  subject: "Science",
  class: "8",
  dueDate: "2030-01-01",
  createdAt: "2029-12-01T10:00:00.000Z",
  status: "pending",
  ...overrides
});

const statusResponse = (assignmentId: string, status: "pending" | "processing" | "completed" | "failed", progress = 0) => ({
  assignmentId,
  status,
  progress,
  message: `${status} message`,
  error: ""
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  fakeSocket.reset();
  useAssessmentStore.setState({ assignments: [], current: null, socket: { connected: false } });
});

describe("assessment store", () => {
  it("adds assignments to the front of the list and persists only the list", () => {
    const { addAssignment } = useAssessmentStore.getState();

    addAssignment(summary("a1"));
    addAssignment(summary("a2"));

    expect(useAssessmentStore.getState().assignments.map((item) => item.id)).toEqual(["a2", "a1"]);

    const stored = JSON.parse(window.localStorage.getItem("vedaai-assignments") ?? "{}");
    expect(Object.keys(stored.state)).toEqual(["assignments"]);
    expect(stored.state.assignments).toHaveLength(2);
  });

  it("registers socket handlers once and tracks the connection", () => {
    const { connectSocket, disconnectSocket } = useAssessmentStore.getState();

    connectSocket();
    connectSocket();

    expect(fakeSocket.listenerCount("jobCompleted")).toBe(1);
    expect(fakeSocket.listenerCount("jobFailed")).toBe(1);
    expect(fakeSocket.connectCalls).toBe(1);
    expect(useAssessmentStore.getState().socket.connected).toBe(true);

    disconnectSocket();
    expect(useAssessmentStore.getState().socket.connected).toBe(false);
  });

  it("watchAssignment joins the room and fetches /status only after the ack", async () => {
    fakeSocket.autoAck = false;
    statusMock.mockResolvedValue(statusResponse("a1", "processing", 25));

    const watching = useAssessmentStore.getState().watchAssignment("a1");

    expect(fakeSocket.joins.map((join) => join.assignmentId)).toEqual(["a1"]);
    expect(statusMock).not.toHaveBeenCalled();
    expect(useAssessmentStore.getState().current).toMatchObject({ assignmentId: "a1", status: null });

    fakeSocket.joins[0].ack(null);
    await watching;

    expect(statusMock).toHaveBeenCalledTimes(1);
    expect(statusMock).toHaveBeenCalledWith("a1");
    expect(useAssessmentStore.getState().current).toMatchObject({
      assignmentId: "a1",
      status: "processing",
      progress: 25,
      message: "processing message",
      error: null
    });
  });

  it("jobCompleted updates the watched assignment and its list entry", async () => {
    const store = useAssessmentStore.getState();
    store.addAssignment(summary("a1"));
    store.addAssignment(summary("a2"));
    statusMock.mockResolvedValue(statusResponse("a1", "processing", 25));
    await store.watchAssignment("a1");

    fakeSocket.trigger("jobCompleted", { assignmentId: "a1", output: { sections: [] } });

    const state = useAssessmentStore.getState();
    expect(state.current).toMatchObject({ assignmentId: "a1", status: "completed", progress: 100, error: null });
    expect(state.assignments.find((item) => item.id === "a1")?.status).toBe("completed");
    expect(state.assignments.find((item) => item.id === "a2")?.status).toBe("pending");
  });

  it("jobFailed stores the error on the watched assignment and its list entry", async () => {
    const store = useAssessmentStore.getState();
    store.addAssignment(summary("a1"));
    statusMock.mockResolvedValue(statusResponse("a1", "pending"));
    await store.watchAssignment("a1");

    fakeSocket.trigger("jobFailed", { assignmentId: "a1", error: "OpenRouter 429" });

    const state = useAssessmentStore.getState();
    expect(state.current).toMatchObject({ status: "failed", error: "OpenRouter 429" });
    expect(state.assignments[0].status).toBe("failed");
  });

  it("events for another assignment only update that list entry", async () => {
    const store = useAssessmentStore.getState();
    store.addAssignment(summary("a1"));
    store.addAssignment(summary("a2"));
    statusMock.mockResolvedValue(statusResponse("a1", "processing", 25));
    await store.watchAssignment("a1");

    fakeSocket.trigger("jobCompleted", { assignmentId: "a2", output: {} });

    const state = useAssessmentStore.getState();
    expect(state.current).toMatchObject({ assignmentId: "a1", status: "processing" });
    expect(state.assignments.find((item) => item.id === "a2")?.status).toBe("completed");
  });

  it("a late /status response does not undo a completed job", async () => {
    fakeSocket.autoAck = false;
    let resolveStatus: (value: ReturnType<typeof statusResponse>) => void = () => {};
    statusMock.mockReturnValue(new Promise((resolve) => (resolveStatus = resolve)));

    const watching = useAssessmentStore.getState().watchAssignment("a1");
    fakeSocket.joins[0].ack(null);
    fakeSocket.trigger("jobCompleted", { assignmentId: "a1", output: {} });
    resolveStatus(statusResponse("a1", "processing", 25));
    await watching;

    expect(useAssessmentStore.getState().current?.status).toBe("completed");
  });

  it("marks the assignment as not found on a 404", async () => {
    statusMock.mockRejectedValue(new ApiError(404, "Assignment not found"));

    await useAssessmentStore.getState().watchAssignment("missing");

    expect(useAssessmentStore.getState().current).toMatchObject({ notFound: true, status: null });
  });

  it("re-joins the room and refreshes the status after a reconnect", async () => {
    statusMock.mockResolvedValue(statusResponse("a1", "processing", 25));
    await useAssessmentStore.getState().watchAssignment("a1");
    expect(fakeSocket.joins).toHaveLength(1);

    fakeSocket.disconnect();
    statusMock.mockResolvedValue(statusResponse("a1", "completed", 100));
    fakeSocket.connect();
    await flush();

    expect(fakeSocket.joins).toHaveLength(2);
    expect(useAssessmentStore.getState().current?.status).toBe("completed");
  });

  it("unwatchAssignment clears the current assignment", async () => {
    statusMock.mockResolvedValue(statusResponse("a1", "pending"));
    await useAssessmentStore.getState().watchAssignment("a1");

    useAssessmentStore.getState().unwatchAssignment();

    expect(useAssessmentStore.getState().current).toBeNull();
  });
});
