"use client";

import { useEffect } from "react";
import { useAssessmentStore } from "@/store/assessment-store";

/** Loads the persisted assignments list after mount (see `skipHydration` in the store). */
export function StoreHydrator() {
  useEffect(() => {
    void useAssessmentStore.persist.rehydrate();
  }, []);

  return null;
}
