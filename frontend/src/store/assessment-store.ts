import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { ApiError, getAssignmentStatus } from "@/lib/api";
import { socket } from "@/lib/socket";
import type {
  AssignmentStatus,
  AssignmentSummary,
  JobCompletedEvent,
  JobFailedEvent
} from "@/types/assignment";

/** How long to wait for the `joinAssignment` ack before fetching the status anyway. */
export const JOIN_TIMEOUT_MS = 5000;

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

export type CurrentStatusUpdate = { assignmentId: string } & Partial<
  Omit<CurrentAssignment, "assignmentId">
>;

type AssessmentState = {
  assignments: AssignmentSummary[];
  current: CurrentAssignment | null;
  socket: { connected: boolean };
  addAssignment: (assignment: AssignmentSummary) => void;
  setCurrentStatus: (update: CurrentStatusUpdate) => void;
  refreshStatus: (assignmentId: string) => Promise<void>;
  connectSocket: () => void;
  watchAssignment: (assignmentId: string) => Promise<void>;
  unwatchAssignment: () => void;
  disconnectSocket: () => void;
};

const isTerminal = (status: AssignmentStatus | null | undefined) =>
  status === "completed" || status === "failed";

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
/** The room joined on the current connection (rooms are lost when the socket disconnects). */
let joinedRoom: string | null = null;

export const useAssessmentStore = create<AssessmentState>()(
  persist(
    (set, get) => {
      const joinRoom = (assignmentId: string) => {
        joinedRoom = assignmentId;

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
        current: null,
        socket: { connected: false },

        addAssignment: (assignment) =>
          set((state) => ({
            assignments: [
              assignment,
              ...state.assignments.filter((item) => item.id !== assignment.id)
            ]
          })),

        setCurrentStatus: (update) =>
          set((state) => {
            const { assignmentId, ...patch } = update;
            const current =
              state.current?.assignmentId === assignmentId
                ? {
                    ...state.current,
                    ...patch,
                    status: nextStatus(state.current.status, patch.status)
                  }
                : state.current;

            const assignments = patch.status
              ? state.assignments.map((item) =>
                  item.id === assignmentId
                    ? { ...item, status: nextStatus(item.status, patch.status) ?? item.status }
                    : item
                )
              : state.assignments;

            return { current, assignments };
          }),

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

              // After a reconnect the server has forgotten our room: join it again
              // (and re-fetch the status, in case the job finished meanwhile).
              const { current } = get();
              if (current && !isTerminal(current.status) && joinedRoom !== current.assignmentId) {
                void joinRoom(current.assignmentId);
              }
            });

            socket.on("disconnect", () => {
              joinedRoom = null;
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
          // Emitted before connecting: socket.io buffers it and sends it on connect.
          const joined = joinRoom(assignmentId);
          get().connectSocket();
          return joined;
        },

        unwatchAssignment: () => set({ current: null }),

        disconnectSocket: () => {
          socket.disconnect();
          set({ socket: { connected: false } });
        }
      };
    },
    {
      name: "vedaai-assignments",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      // The backend has no list endpoint yet, so only the list is persisted.
      partialize: (state) => ({ assignments: state.assignments }),
      // Rehydrated from <StoreHydrator /> after mount so server and client render the same HTML.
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
