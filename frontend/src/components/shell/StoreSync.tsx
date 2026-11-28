"use client";

import { useEffect } from "react";
import { useAssessmentStore, useStoreHydrated } from "@/store/assessment-store";

/**
 * Loads the saved papers after mount (the store skips hydration so server and client HTML
 * match), then follows any paper still in flight so the bell hears when it finishes.
 */
export function StoreSync() {
  const hydrated = useStoreHydrated();

  useEffect(() => {
    void useAssessmentStore.persist.rehydrate();
  }, []);

  useEffect(() => {
    if (hydrated) {
      useAssessmentStore.getState().syncInFlight();
    }
  }, [hydrated]);

  return null;
}
