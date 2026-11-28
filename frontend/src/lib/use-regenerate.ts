"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { describeApiError, regenerateAssignment } from "@/lib/api";
import { useAssessmentStore } from "@/store/assessment-store";
import { showToast } from "@/store/toast-store";

type RegenerateOptions = {
  /** Go to the paper's progress page afterwards. Off when already on it. */
  navigate?: boolean;
};

/**
 * Writes the same paper again (Regenerate, Try again). The server reuses the brief and the
 * reference text it kept, so this works for papers with a file, a past due date, or no brief
 * in this browser. The paper keeps its id; its progress shows again until the new version lands.
 */
export function useRegenerate() {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);

  const regenerate = useCallback(
    async (id: string, { navigate = true }: RegenerateOptions = {}) => {
      setPendingId(id);

      try {
        const { jobId } = await regenerateAssignment(id);
        useAssessmentStore.getState().restartAssignment(id, jobId);

        if (navigate) {
          router.push(`/assignments/${id}/status`);
        }
      } catch (error) {
        showToast(describeApiError(error));
      } finally {
        setPendingId(null);
      }
    },
    [router]
  );

  return { regenerate, pendingId };
}
