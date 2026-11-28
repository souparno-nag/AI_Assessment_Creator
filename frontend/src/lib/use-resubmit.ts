"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { createAssignment, describeApiError } from "@/lib/api";
import { buildAssignmentFormData, submissionFromSummary } from "@/lib/assignment-form";
import { todayISO } from "@/lib/date";
import { useAssessmentStore } from "@/store/assessment-store";
import { showToast } from "@/store/toast-store";

/**
 * Sends a stored brief again (Regenerate, Write another version, Try again). The new run is
 * a new paper in the list. When the brief can't be resent as-is (its file isn't kept in the
 * browser, or the due date has passed), the brief opens in the form instead.
 */
export function useResubmit() {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);

  const resubmit = useCallback(
    async (id: string) => {
      const store = useAssessmentStore.getState();
      const source = store.assignments.find((item) => item.id === id);

      if (!source) {
        return;
      }

      if (source.fileName || source.dueDate < todayISO()) {
        router.push(`/assignments/new?from=${encodeURIComponent(id)}`);
        return;
      }

      setPendingId(id);

      try {
        const { assignmentId } = await createAssignment(
          buildAssignmentFormData(submissionFromSummary(source))
        );

        store.addAssignment({
          ...source,
          id: assignmentId,
          createdAt: new Date().toISOString(),
          status: "pending",
          startedAt: undefined,
          finishedAt: undefined,
          error: undefined
        });
        router.push(`/assignments/${assignmentId}/status`);
      } catch (error) {
        showToast(describeApiError(error));
      } finally {
        setPendingId(null);
      }
    },
    [router]
  );

  return { resubmit, pendingId };
}
