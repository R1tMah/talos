"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { useDataChanged } from "@/lib/undo";

/** The reminder set as a job's next action, as the job page shows and edits it. */
export interface NextAction {
  id: string;
  body: string;
  due: string | null;
  /** Long-term reminders keep their "show from" day when edited here. */
  surface: string | null;
}

/**
 * The open reminder `id` names, or null when there's none: no id, or the reminder is done or
 * removed (the job then has no next action until a new one is set). `failed` when the read fails.
 */
export function useNextAction(id: string | null | undefined) {
  const [data, setData] = useState<NextAction | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  const reload = useCallback(async () => {
    if (id === undefined) return;
    if (id === null) return setData(null), setState("ready");
    const { data: r, error } = await createClient().from("reminders").select("id, body, due_date, surface_date, done_at, deleted_at").eq("id", id).maybeSingle();
    if (error) return setState("failed");
    setData(r && !r.done_at && !r.deleted_at ? { id: r.id, body: r.body, due: r.due_date, surface: r.surface_date } : null);
    setState("ready");
  }, [id]);

  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);

  return { data, state, reload };
}
