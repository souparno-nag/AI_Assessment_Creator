import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSocket } from "@/test/fake-socket";
import { makeSummary } from "@/test/factories";
import { ApiError, getAssignmentStatus } from "@/lib/api";
import { STORAGE_KEY, useAssessmentStore } from "@/store/assessment-store";
import { useToastStore } from "@/store/toast-store";
import type { AssignmentStatus } from "@/types/assignment";

vi.mock("socket.io-client", async () => (await import("@/test/fake-socket")).socketIoClientMock);
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getAssignmentStatus: vi.fn()
}));

const statusMock = vi.mocked(getAssignmentStatus);

const statusResponse = (assignmentId: string, status: AssignmentStatus, progress = 0) => ({
  assignmentId,
  status,
  progress,
  message: `${status} message`,
  error: ""
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  fakeSocket.reset();
  useToastStore.setState({ toast: null });
  useAssessmentStore.setState({
    assignments: [],
    notifications: [],
    settings: { schoolName: "" },
    current: null,
    socket: { connected: false }
  });
});

describe("assessment store", () => {
  it("adds papers to the front of the list and persists the list, notifications and settings only", () => {
    const { addAssignment } = useAssessmentStore.getState();

    addAssignment(makeSummary({ id: "a1" }));
    addAssignment(makeSummary({ id: "a2" }));

    expect(useAssessmentStore.getState().assignments.map((item) => item.id)).toEqual(["a2", "a1"]);

    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}");
    expect(Object.keys(stored.state).sort()).toEqual(["assignments", "notifications", "settings"]);
    expect(stored.state.assignments).toHaveLength(2);
  });

  it("keeps the school name once per browser", () => {
    useAssessmentStore.getState().setSchoolName("St. Xavier's School");

    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}");
    expect(stored.state.settings).toEqual({ schoolName: "St. Xavier's School" });
  });

  it("sets and clears one paper's time allowed", () => {
    const store = useAssessmentStore.getState();
    ["a1", "a2"].forEach((id) => store.addAssignment(makeSummary({ id })));

    store.setPaperDuration("a1", 90);
    expect(useAssessmentStore.getState().assignments.map((item) => item.durationMinutes)).toEqual([undefined, 90]);

    store.setPaperDuration("a1", null);
    expect(useAssessmentStore.getState().assignments.find((item) => item.id === "a1")).not.toHaveProperty("durationMinutes");
  });

  it("removes a paper and restores it in place", () => {
    const store = useAssessmentStore.getState();
    ["a1", "a2", "a3"].forEach((id) => store.addAssignment(makeSummary({ id })));

    const removed = store.removeAssignment("a2");
    expect(useAssessmentStore.getState().assignments.map((item) => item.id)).toEqual(["a3", "a1"]);

    store.restoreAssignment(removed!.item, removed!.index);
    expect(useAssessmentStore.getState().assignments.map((item) => item.id)).toEqual(["a3", "a2", "a1"]);
    expect(store.removeAssignment("missing")).toBeNull();
  });

  it("registers socket handlers once and tracks the connection", () => {
    const { connectSocket, disconnectSocket } = useAssessmentStore.getState();

    connectSocket();
    connectSocket();

    expect(fakeSocket.listenerCount("jobCompleted")).toBe(1);
    expect(fakeSocket.listenerCount("jobFailed")).toBe(1);
    expect(fakeSocket.listenerCount("jobProgress")).toBe(1);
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
      error: null
    });
  });

  it("jobCompleted updates the watched paper, its list entry and the bell without a toast", async () => {
    const store = useAssessmentStore.getState();
    store.addAssignment(makeSummary({ id: "a1" }));
    store.addAssignment(makeSummary({ id: "a2" }));
    // Connecting also follows a2, which is still in flight; it stays queued.
    statusMock.mockImplementation(async (id) => statusResponse(id, id === "a1" ? "processing" : "pending", 25));
    await store.watchAssignment("a1");
    await flush();
    expect(fakeSocket.joins.map((join) => join.assignmentId).sort()).toEqual(["a1", "a2"]);

    fakeSocket.trigger("jobCompleted", { assignmentId: "a1", output: { sections: [] } });

    const state = useAssessmentStore.getState();
    expect(state.current).toMatchObject({ assignmentId: "a1", status: "completed", progress: 100 });
    const a1 = state.assignments.find((item) => item.id === "a1");
    expect(a1).toMatchObject({ status: "completed" });
    expect(a1?.startedAt).toBeTruthy();
    expect(a1?.finishedAt).toBeTruthy();
    expect(state.assignments.find((item) => item.id === "a2")?.status).toBe("pending");
    expect(state.notifications).toEqual([
      expect.objectContaining({ id: "a1:completed", kind: "completed", title: "Electricity and circuits", unread: false })
    ]);
    expect(useToastStore.getState().toast).toBeNull();
  });

  it("jobFailed for a paper nobody is watching adds an unread notification and a toast", async () => {
    const store = useAssessmentStore.getState();
    store.addAssignment(makeSummary({ id: "a1", title: "Light" }));
    store.connectSocket();

    fakeSocket.trigger("jobFailed", { assignmentId: "a1", error: "OpenRouter request failed with 429" });

    const state = useAssessmentStore.getState();
    expect(state.assignments[0]).toMatchObject({ status: "failed", error: "OpenRouter request failed with 429" });
    expect(state.notifications[0]).toMatchObject({ id: "a1:failed", unread: true });
    expect(useToastStore.getState().toast).toMatchObject({
      message: "Light couldn't be written.",
      action: { label: "See why", href: "/assignments/a1/status" }
    });

    // The same outcome is only announced once.
    fakeSocket.trigger("jobFailed", { assignmentId: "a1", error: "again" });
    expect(useAssessmentStore.getState().notifications).toHaveLength(1);
  });

  it("quiet updates record the outcome as read without a toast", () => {
    const store = useAssessmentStore.getState();
    store.addAssignment(makeSummary({ id: "a1" }));

    store.setCurrentStatus({ assignmentId: "a1", status: "completed", quiet: true });

    expect(useAssessmentStore.getState().notifications[0]).toMatchObject({ unread: false });
    expect(useToastStore.getState().toast).toBeNull();
  });

  it("events for another paper only update that list entry", async () => {
    const store = useAssessmentStore.getState();
    store.addAssignment(makeSummary({ id: "a1" }));
    store.addAssignment(makeSummary({ id: "a2" }));
    statusMock.mockImplementation(async (id) => statusResponse(id, id === "a1" ? "processing" : "pending", 25));
    await store.watchAssignment("a1");
    await flush();

    fakeSocket.trigger("jobCompleted", { assignmentId: "a2", output: {} });

    const state = useAssessmentStore.getState();
    expect(state.current).toMatchObject({ assignmentId: "a1", status: "processing" });
    expect(state.assignments.find((item) => item.id === "a2")?.status).toBe("completed");
  });

  it("jobProgress moves the watched paper and its list entry along", async () => {
    const store = useAssessmentStore.getState();
    store.addAssignment(makeSummary({ id: "a1" }));
    statusMock.mockResolvedValue(statusResponse("a1", "pending"));
    await store.watchAssignment("a1");

    fakeSocket.trigger("jobProgress", {
      assignmentId: "a1",
      status: "processing",
      progress: 80,
      message: "Checking the paper",
      error: ""
    });

    const state = useAssessmentStore.getState();
    expect(state.current).toMatchObject({ status: "processing", progress: 80, message: "Checking the paper", error: null });
    expect(state.assignments[0].status).toBe("processing");
    expect(state.assignments[0].startedAt).toBeTruthy();
    expect(state.notifications).toEqual([]);

    fakeSocket.trigger("jobProgress", {
      assignmentId: "a1",
      status: "processing",
      progress: 25,
      message: "Trying again in 15 s. Attempt 2 of 3.",
      error: "OpenRouter request failed with 429"
    });

    expect(useAssessmentStore.getState().current).toMatchObject({
      progress: 25,
      message: "Trying again in 15 s. Attempt 2 of 3.",
      error: "OpenRouter request failed with 429"
    });
  });

  it("a late jobProgress does not undo a completed or failed job", async () => {
    const store = useAssessmentStore.getState();
    store.addAssignment(makeSummary({ id: "a1" }));
    store.addAssignment(makeSummary({ id: "a2" }));
    statusMock.mockImplementation(async (id) => statusResponse(id, "processing", 25));
    await store.watchAssignment("a1");
    const late = (assignmentId: string) =>
      fakeSocket.trigger("jobProgress", {
        assignmentId,
        status: "processing",
        progress: 25,
        message: "Trying again now. Attempt 3 of 3.",
        error: "OpenRouter request failed with 503"
      });

    fakeSocket.trigger("jobCompleted", { assignmentId: "a1", output: {} });
    late("a1");

    expect(useAssessmentStore.getState().current).toMatchObject({
      status: "completed",
      progress: 100,
      message: "Question paper generated",
      error: null
    });
    expect(useAssessmentStore.getState().assignments.find((item) => item.id === "a1")?.status).toBe("completed");

    fakeSocket.trigger("jobFailed", { assignmentId: "a2", error: "OpenRouter request failed with 429" });
    late("a2");

    expect(useAssessmentStore.getState().assignments.find((item) => item.id === "a2")).toMatchObject({
      status: "failed",
      error: "OpenRouter request failed with 429"
    });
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

    expect(useAssessmentStore.getState().current).toMatchObject({ status: "completed", progress: 100 });
  });

  it("marks the paper as not found on a 404", async () => {
    statusMock.mockRejectedValue(new ApiError(404, "Assignment not found"));

    await useAssessmentStore.getState().watchAssignment("missing");

    expect(useAssessmentStore.getState().current).toMatchObject({ notFound: true, status: null });
  });

  it("follows papers still in flight and hears that one finished while away", async () => {
    const store = useAssessmentStore.getState();
    store.addAssignment(makeSummary({ id: "done", status: "completed" }));
    store.addAssignment(makeSummary({ id: "waiting", status: "pending", title: "Fractions" }));
    statusMock.mockResolvedValue(statusResponse("waiting", "completed", 100));

    store.syncInFlight();
    await flush();

    expect(fakeSocket.joins.map((join) => join.assignmentId)).toEqual(["waiting"]);
    expect(useAssessmentStore.getState().assignments.find((item) => item.id === "waiting")?.status).toBe("completed");
    expect(useAssessmentStore.getState().notifications[0]).toMatchObject({ id: "waiting:completed", unread: true });
    expect(useToastStore.getState().toast?.message).toBe("Fractions is ready.");

    // Already joined on this connection: nothing to do.
    store.syncInFlight();
    expect(fakeSocket.joins).toHaveLength(1);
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

  it("marks notifications read", () => {
    useAssessmentStore.setState({
      notifications: [
        { id: "a:completed", assignmentId: "a", kind: "completed", title: "A", at: "2030-01-01T00:00:00Z", unread: true },
        { id: "b:failed", assignmentId: "b", kind: "failed", title: "B", at: "2030-01-01T00:00:00Z", unread: true }
      ]
    });

    useAssessmentStore.getState().markNotificationRead("a:completed");
    expect(useAssessmentStore.getState().notifications.map((item) => item.unread)).toEqual([false, true]);

    useAssessmentStore.getState().markAllNotificationsRead();
    expect(useAssessmentStore.getState().notifications.every((item) => !item.unread)).toBe(true);
  });

  describe("regenerating a paper in place", () => {
    it("restartAssignment puts a finished paper back in the queue, and the watched one too", async () => {
      const store = useAssessmentStore.getState();
      store.addAssignment(
        makeSummary({
          id: "a1",
          status: "completed",
          runId: "run-1",
          durationMinutes: 45,
          startedAt: "2030-01-01T09:00:05.000Z",
          finishedAt: "2030-01-01T09:00:30.000Z"
        })
      );
      store.addAssignment(makeSummary({ id: "a2", status: "failed", error: "boom" }));
      statusMock.mockResolvedValue(statusResponse("a1", "completed", 100));
      await store.watchAssignment("a1");
      expect(useAssessmentStore.getState().current?.status).toBe("completed");

      store.restartAssignment("a1", "run-2");

      const state = useAssessmentStore.getState();
      const a1 = state.assignments.find((item) => item.id === "a1");
      expect(a1).toMatchObject({ status: "pending", runId: "run-2", durationMinutes: 45, title: "Electricity and circuits" });
      expect(a1).not.toHaveProperty("startedAt");
      expect(a1).not.toHaveProperty("finishedAt");
      expect(a1).not.toHaveProperty("error");
      expect(state.current).toEqual({
        assignmentId: "a1",
        status: "pending",
        progress: 0,
        message: "Generation job queued",
        error: null,
        notFound: false,
        loadError: null
      });

      // A failed paper that isn't watched: only its list entry changes.
      store.restartAssignment("a2", "run-3");
      const after = useAssessmentStore.getState();
      expect(after.assignments.find((item) => item.id === "a2")).toMatchObject({ status: "pending", runId: "run-3" });
      expect(after.assignments.find((item) => item.id === "a2")).not.toHaveProperty("error");
      expect(after.current?.assignmentId).toBe("a1");
    });

    it("leaves the list alone for a paper this browser doesn't know", () => {
      useAssessmentStore.getState().addAssignment(makeSummary({ id: "a1", status: "completed" }));

      useAssessmentStore.getState().restartAssignment("elsewhere", "run-2");

      expect(useAssessmentStore.getState().assignments).toEqual([makeSummary({ id: "a1", status: "completed" })]);
    });

    it("a late /status after a restart still can't undo the new run once it completes", async () => {
      const store = useAssessmentStore.getState();
      store.addAssignment(makeSummary({ id: "a1", status: "completed", runId: "run-1" }));
      statusMock.mockResolvedValue(statusResponse("a1", "completed", 100));
      await store.watchAssignment("a1");

      store.restartAssignment("a1", "run-2");
      fakeSocket.trigger("jobProgress", { assignmentId: "a1", status: "processing", progress: 25, message: "Writing questions", error: "" });
      expect(useAssessmentStore.getState().current).toMatchObject({ status: "processing", progress: 25 });

      fakeSocket.trigger("jobCompleted", { assignmentId: "a1", output: {} });
      // A poll sent while the new run was writing answers late.
      store.setCurrentStatus({ assignmentId: "a1", status: "processing", progress: 25, message: "Writing questions" });

      const state = useAssessmentStore.getState();
      expect(state.current).toMatchObject({ status: "completed", progress: 100 });
      expect(state.assignments[0].status).toBe("completed");
    });

    it("announces each run's outcome, so a second completion gets its own notification", () => {
      const store = useAssessmentStore.getState();
      store.addAssignment(makeSummary({ id: "a1", runId: "run-1", title: "Light" }));
      store.connectSocket();

      fakeSocket.trigger("jobCompleted", { assignmentId: "a1", output: {} });
      store.restartAssignment("a1", "run-2");
      fakeSocket.trigger("jobCompleted", { assignmentId: "a1", output: {} });
      // The same run is still only announced once.
      fakeSocket.trigger("jobCompleted", { assignmentId: "a1", output: {} });

      expect(useAssessmentStore.getState().notifications.map((item) => item.id)).toEqual([
        "a1:run-2:completed",
        "a1:run-1:completed"
      ]);
      expect(useToastStore.getState().toast?.message).toBe("Light is ready.");
    });

    it("keeps the old notification ids for papers stored without a run, and still loads them", async () => {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: 1,
          state: {
            assignments: [makeSummary({ id: "old", status: "completed" })],
            notifications: [
              { id: "old:completed", assignmentId: "old", kind: "completed", title: "Electricity and circuits", at: "2030-01-01T00:00:00Z", unread: true }
            ],
            settings: { schoolName: "" }
          }
        })
      );

      await useAssessmentStore.persist.rehydrate();

      expect(useAssessmentStore.getState().notifications).toEqual([
        expect.objectContaining({ id: "old:completed", unread: true })
      ]);

      // A paper without a run id still names its outcomes the old way.
      useAssessmentStore.getState().addAssignment(makeSummary({ id: "legacy" }));
      useAssessmentStore.getState().setCurrentStatus({ assignmentId: "legacy", status: "failed", error: "boom", quiet: true });
      expect(useAssessmentStore.getState().notifications[0].id).toBe("legacy:failed");
    });
  });

  it("unwatchAssignment clears the current paper", async () => {
    statusMock.mockResolvedValue(statusResponse("a1", "pending"));
    await useAssessmentStore.getState().watchAssignment("a1");

    useAssessmentStore.getState().unwatchAssignment();

    expect(useAssessmentStore.getState().current).toBeNull();
  });
});
