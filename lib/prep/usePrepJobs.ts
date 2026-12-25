"use client";

import { useCallback, useEffect, useState } from "react";
import { loadOpportunities } from "../recruiting/loadOpportunities";
import { useDataChanged } from "../undo";
import type { PrepJob } from "./PrepJob";
import { prepJobsFrom } from "./prepJobsFrom";

/**
 * The jobs an entry can be for, read once `enabled` and after any write or Undo. Null until read;
 * a failed reload keeps the last list. Off while the log isn't on the database, so a job page
 * there makes no extra reads.
 */
export function usePrepJobs(enabled: boolean) {
  const [jobs, setJobs] = useState<PrepJob[] | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    if (!enabled) return;
    const d = await loadOpportunities();
    setFailed(!d);
    if (d) setJobs(prepJobsFrom(d.rows));
  }, [enabled]);
  useDataChanged(reload);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { jobs, failed };
}
