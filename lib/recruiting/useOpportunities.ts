"use client";

import { useCallback, useEffect, useState } from "react";
import { useDataChanged } from "../undo";
import { loadOpportunities, type LoadedOpportunities } from "./loadOpportunities";

/**
 * The Applications list's data, read once and again after any write or Undo anywhere. A failed
 * reload keeps what was shown and sets `failed`; the screen offers Retry.
 */
export function useOpportunities() {
  const [data, setData] = useState<LoadedOpportunities | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    const d = await loadOpportunities();
    setFailed(!d);
    if (d) setData(d);
  }, []);
  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, failed, reload };
}
