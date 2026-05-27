import { create } from "zustand";

type GenerationStatus = "idle" | "queued" | "processing" | "completed" | "failed";

type AssessmentState = {
  currentAssignmentId: string | null;
  status: GenerationStatus;
  setCurrentAssignment: (assignmentId: string) => void;
  setStatus: (status: GenerationStatus) => void;
  reset: () => void;
};

export const useAssessmentStore = create<AssessmentState>((set) => ({
  currentAssignmentId: null,
  status: "idle",
  setCurrentAssignment: (assignmentId) =>
    set({ currentAssignmentId: assignmentId, status: "queued" }),
  setStatus: (status) => set({ status }),
  reset: () => set({ currentAssignmentId: null, status: "idle" })
}));
