import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { ApiError, getAssignmentStatus } from "@/lib/api";
import { socket } from "@/lib/socket";
import { showToast } from "@/store/toast-store";
import type {
  AssignmentStatus,
  AssignmentSummary,
  JobCompletedEvent,
  JobFailedEvent,
  JobProgressEvent,
  PaperNotification
} from "@/types/assignment";

/** How long to wait for the `joinAssignment` ack before fetching the status anyway. */
export const JOIN_TIMEOUT_MS = 5000;
export const STORAGE_KEY = "prashna-papers";
const MAX_NOTIFICATIONS = 30;

export type CurrentAssignment = {
  assignmentId: string;
  /** `null` until the first status arrives. */
  status: AssignmentStatus | null;
  progress: number;
  message: string;
  /** The job's error when generation failed. */
  error: string | null;
  /** `/status` answered 404. */
  notFound: boolean;
  /** `/status` could not be loaded (network or server error). */
  loadError: string | null;
};

export type CurrentStatusUpdate = {
  assignmentId: string;
  /** The person is already looking at the result: record it as read and don't toast. */
  quiet?: boolean;
} & Partial<Omit<CurrentAssignment, "assignmentId">>;

/** Per-browser preferences, not tied to any one paper. */
export type Settings = {
  /** The school printed at the top of every paper. Empty means the deployment's default. */
  schoolName: string;
};

type AssessmentState = {
  assignments: AssignmentSummary[];
  notifications: PaperNotification[];
  settings: Settings;
  current: CurrentAssignment | null;
  socket: { connected: boolean };
  addAssignment: (assignment: AssignmentSummary) => void;
  /** Removes a paper from this browser's list; returns what is needed to undo it. */
  removeAssignment: (id: string) => { item: AssignmentSummary; index: number } | null;
  restoreAssignment: (item: AssignmentSummary, index: number) => void;
  setSchoolName: (schoolName: string) => void;
  /** Sets one paper's time allowed; `null` goes back to the default from its marks. */
  setPaperDuration: (id: string, minutes: number | null) => void;
  setCurrentStatus: (update: CurrentStatusUpdate) => void;
  /**
   * A regenerate started a new run (`runId`) of a finished paper: back to queued, on purpose
   * past the guard that keeps late updates from moving a finished paper backwards.
   */
  restartAssignment: (id: string, runId: string) => void;
  refreshStatus: (assignmentId: string) => Promise<void>;
  connectSocket: () => void;
  /** Follows every paper that is still queued or writing, so the bell hears when it ends. */
  syncInFlight: () => void;
  watchAssignment: (assignmentId: string) => Promise<void>;
  unwatchAssignment: () => void;
  disconnectSocket: () => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
};

const isTerminal = (status: AssignmentStatus | null | undefined) =>
  status === "completed" || status === "failed";

/** An update that would move a finished job back to pending/processing (a late `/status`
 *  response or progress event). */
const isStale = (previous: AssignmentStatus | null | undefined, incoming: AssignmentStatus | null | undefined) =>
  isTerminal(previous) && !!incoming && !isTerminal(incoming);

/** Each run of a paper announces its own outcome. */
const notificationId = (item: AssignmentSummary, kind: PaperNotification["kind"]) =>
  item.runId ? `${item.id}:${item.runId}:${kind}` : `${item.id}:${kind}`;

/** A late `/status` response must not move a finished job back to pending/processing. */
function nextStatus(
  previous: AssignmentStatus | null | undefined,
  incoming: AssignmentStatus | null | undefined
) {
  if (incoming === undefined || incoming === null) {
    return previous ?? null;
  }

  return isTerminal(previous) && !isTerminal(incoming) ? previous ?? null : incoming;
}

let handlersRegistered = false;
/** Rooms joined on the current connection (the server forgets them when the socket drops). */
const joinedRooms = new Set<string>();

export const useAssessmentStore = create<AssessmentState>()(
  persist(
    (set, get) => {
      const joinRoom = (assignmentId: string) => {
        joinedRooms.add(assignmentId);

        return new Promise<void>((resolve) => {
          // The ack fires once the socket is in the room (or with an error after the timeout).
          // Either way, fetch /status once: a fast job may have finished before we joined.
          socket.timeout(JOIN_TIMEOUT_MS).emit("joinAssignment", assignmentId, () => {
            void get()
              .refreshStatus(assignmentId)
              .finally(() => resolve());
          });
        });
      };

      return {
        assignments: [],
        notifications: [],
        settings: { schoolName: "" },
        current: null,
        socket: { connected: false },

        addAssignment: (assignment) =>
          set((state) => ({
            assignments: [
              assignment,
              ...state.assignments.filter((item) => item.id !== assignment.id)
            ]
          })),

        removeAssignment: (id) => {
          const { assignments } = get();
          const index = assignments.findIndex((item) => item.id === id);

          if (index < 0) {
            return null;
          }

          set({ assignments: assignments.filter((item) => item.id !== id) });
          return { item: assignments[index], index };
        },

        restoreAssignment: (item, index) =>
          set((state) => {
            if (state.assignments.some((existing) => existing.id === item.id)) {
              return state;
            }

            const assignments = [...state.assignments];
            assignments.splice(Math.min(index, assignments.length), 0, item);
            return { assignments };
          }),

        setSchoolName: (schoolName) => set((state) => ({ settings: { ...state.settings, schoolName } })),

        setPaperDuration: (id, minutes) =>
          set((state) => ({
            assignments: state.assignments.map((item) => {
              if (item.id !== id) {
                return item;
              }

              const next = { ...item };

              if (minutes === null) {
                delete next.durationMinutes;
              } else {
                next.durationMinutes = minutes;
              }

              return next;
            })
          })),

        setCurrentStatus: (update) => {
          const { assignmentId, quiet = false, ...patch } = update;
          const state = get();
          const now = new Date().toISOString();
          const watching = state.current?.assignmentId === assignmentId;
          const seen = watching || quiet;
          const created: PaperNotification[] = [];

          // A stale update is ignored whole, so a finished job keeps its progress, message and error.
          const current = watching && state.current && !isStale(state.current.status, patch.status)
            ? { ...state.current, ...patch, status: nextStatus(state.current.status, patch.status) }
            : state.current;

          const assignments = patch.status
            ? state.assignments.map((item) => {
                if (item.id !== assignmentId) {
                  return item;
                }

                const status = nextStatus(item.status, patch.status) ?? item.status;

                if (status === item.status) {
                  return status === "failed" && patch.status === "failed" && patch.error && patch.error !== item.error
                    ? { ...item, error: patch.error }
                    : item;
                }

                const next: AssignmentSummary = { ...item, status };

                if (status === "processing") {
                  next.startedAt = item.startedAt ?? now;
                }

                if (status === "completed" || status === "failed") {
                  next.finishedAt = item.finishedAt ?? now;
                  next.error = status === "failed" ? patch.error ?? item.error : undefined;
                  created.push({
                    id: notificationId(item, status),
                    assignmentId,
                    kind: status,
                    title: item.title,
                    at: now,
                    // Someone watching the page already sees the result.
                    unread: !seen
                  });
                }

                return next;
              })
            : state.assignments;

          const fresh = created.filter(
            (notification) => !state.notifications.some((existing) => existing.id === notification.id)
          );

          set({
            current,
            assignments,
            notifications: fresh.length
              ? [...fresh, ...state.notifications].slice(0, MAX_NOTIFICATIONS)
              : state.notifications
          });

          for (const notification of fresh) {
            if (notification.unread) {
              showToast(
                notification.kind === "completed"
                  ? `${notification.title} is ready.`
                  : `${notification.title} couldn't be written.`,
                notification.kind === "completed"
                  ? { label: "Open", href: `/assignments/${assignmentId}` }
                  : { label: "See why", href: `/assignments/${assignmentId}/status` }
              );
            }
          }
        },

        restartAssignment: (id, runId) =>
          set((state) => ({
            assignments: state.assignments.map((item) => {
              if (item.id !== id) {
                return item;
              }

              // The same paper: its brief and time allowed stay.
              const next: AssignmentSummary = { ...item, status: "pending", runId };
              delete next.startedAt;
              delete next.finishedAt;
              delete next.error;
              return next;
            }),
            current:
              state.current?.assignmentId === id
                ? {
                    ...state.current,
                    status: "pending",
                    progress: 0,
                    message: "Generation job queued",
                    error: null,
                    notFound: false,
                    loadError: null
                  }
                : state.current
          })),

        refreshStatus: async (assignmentId) => {
          try {
            const response = await getAssignmentStatus(assignmentId);
            get().setCurrentStatus({
              assignmentId,
              status: response.status,
              progress: response.progress,
              message: response.message,
              error: response.error || null,
              notFound: false,
              loadError: null
            });
          } catch (error) {
            if (error instanceof ApiError && error.status === 404) {
              get().setCurrentStatus({ assignmentId, notFound: true, loadError: null });
              return;
            }

            get().setCurrentStatus({
              assignmentId,
              loadError: error instanceof Error ? error.message : String(error)
            });
          }
        },

        connectSocket: () => {
          if (!handlersRegistered) {
            handlersRegistered = true;

            socket.on("connect", () => {
              set({ socket: { connected: true } });

              // After a (re)connect, join every room this connection hasn't joined yet:
              // the watched paper and anything still in flight.
              const { current, assignments } = get();
              const ids = new Set(
                assignments.filter((item) => !isTerminal(item.status)).map((item) => item.id)
              );

              if (current && !isTerminal(current.status)) {
                ids.add(current.assignmentId);
              }

              ids.forEach((id) => {
                if (!joinedRooms.has(id)) {
                  void joinRoom(id);
                }
              });
            });

            socket.on("disconnect", () => {
              joinedRooms.clear();
              set({ socket: { connected: false } });
            });

            socket.on("jobCompleted", (event: JobCompletedEvent) => {
              get().setCurrentStatus({
                assignmentId: event.assignmentId,
                status: "completed",
                progress: 100,
                message: "Question paper generated",
                error: null
              });
            });

            // A stage of the writing, or a retry with its cause. Polling `/status` goes through
            // the same setCurrentStatus, so the two can't disagree.
            socket.on("jobProgress", (event: JobProgressEvent) => {
              get().setCurrentStatus({
                assignmentId: event.assignmentId,
                status: event.status,
                progress: event.progress,
                message: event.message,
                error: event.error || null
              });
            });

            socket.on("jobFailed", (event: JobFailedEvent) => {
              get().setCurrentStatus({
                assignmentId: event.assignmentId,
                status: "failed",
                progress: 100,
                message: "Question paper generation failed",
                error: event.error || "Question paper generation failed"
              });
            });
          }

          if (!socket.connected) {
            socket.connect();
          }
        },

        syncInFlight: () => {
          const pending = get()
            .assignments.filter((item) => !isTerminal(item.status) && !joinedRooms.has(item.id))
            .map((item) => item.id);

          if (pending.length === 0) {
            return;
          }

          // Emitted before connecting: socket.io buffers them and sends them on connect.
          pending.forEach((id) => void joinRoom(id));
          get().connectSocket();
        },

        watchAssignment: (assignmentId) => {
          set({
            current: {
              assignmentId,
              status: null,
              progress: 0,
              message: "",
              error: null,
              notFound: false,
              loadError: null
            }
          });
          const joined = joinRoom(assignmentId);
          get().connectSocket();
          return joined;
        },

        unwatchAssignment: () => set({ current: null }),

        disconnectSocket: () => {
          socket.disconnect();
          set({ socket: { connected: false } });
        },

        markNotificationRead: (id) =>
          set((state) => ({
            notifications: state.notifications.map((item) =>
              item.id === id ? { ...item, unread: false } : item
            )
          })),

        markAllNotificationsRead: () =>
          set((state) => ({
            notifications: state.notifications.map((item) => ({ ...item, unread: false }))
          }))
      };
    },
    {
      name: STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      // The backend has no list endpoint yet, so the papers and their notifications live here,
      // along with this browser's settings.
      partialize: (state) => ({
        assignments: state.assignments,
        notifications: state.notifications,
        settings: state.settings
      }),
      // Rehydrated from <StoreSync /> after mount so server and client render the same HTML.
      skipHydration: true
    }
  )
);

/** `true` once the persisted list has been loaded from localStorage. */
export function useStoreHydrated() {
  return useSyncExternalStore(
    (onChange) => useAssessmentStore.persist.onFinishHydration(onChange),
    () => useAssessmentStore.persist.hasHydrated(),
    () => false
  );
}
