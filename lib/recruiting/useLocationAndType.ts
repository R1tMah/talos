"use client";

import { useCallback, useEffect, useState } from "react";
import { useDataChanged } from "../undo";
import { loadOpportunityDetails } from "./loadOpportunityDetails";

type Load = Awaited<ReturnType<typeof loadOpportunityDetails>> | { status: "loading" };

/**
 * A job page's location and employment type, re-read after any write or Undo (the Edit sheet
 * saves them). A failed re-read keeps what was shown, so a blip doesn't swap the values for an error.
 */
export function useLocationAndType(recordId: string) {
  const [state, setState] = useState<Load>({ status: "loading" });
  const reload = useCallback(async () => {
    const out = await loadOpportunityDetails(recordId);
    setState((was) => (out.status === "failed" && was.status === "ready" ? was : out));
  }, [recordId]);
  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);
  return { state, reload };
}
