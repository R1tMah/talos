"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { useDataChanged } from "@/lib/undo";

/** A callback linked to an application, as the job page lists it (read-only; the callbacks screens own them). */
export interface JobEvent {
  id: string;
  date: string | null;
  kind: string;
  outcome: string | null;
}

/** The callbacks linked to an application, latest date first, undated last. Null id: none to read. */
export function useJobEvents(applicationId: string | null) {
  const [data, setData] = useState<JobEvent[] | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  const reload = useCallback(async () => {
    if (!applicationId) return setData([]), setState("ready");
    const { data: rows, error } = await createClient().from("callbacks").select("id, logical_date, kind, outcome")
      .eq("application_id", applicationId).is("deleted_at", null)
      .order("logical_date", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false });
    if (error) return setState("failed");
    setData(rows.map((r) => ({ id: r.id, date: r.logical_date, kind: r.kind, outcome: r.outcome })));
    setState("ready");
  }, [applicationId]);

  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);

  return { data, state, reload };
}
