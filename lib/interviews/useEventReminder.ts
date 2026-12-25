"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { useDataChanged } from "../undo";

export interface EventReminder {
  body: string;
  dueDate: string | null;
  done: boolean;
}

/** The event's linked reminder: null for none (or removed), undefined while loading, "failed" when the read fails. */
export function useEventReminder(reminderId: string | null) {
  const [reminder, setReminder] = useState<EventReminder | null | undefined | "failed">(undefined);
  const reload = useCallback(async () => {
    if (!reminderId) return setReminder(null);
    const { data, error } = await createClient().from("reminders").select("body, due_date, done_at, deleted_at").eq("id", reminderId).maybeSingle();
    if (error) return setReminder("failed");
    setReminder(data && !data.deleted_at ? { body: data.body, dueDate: data.due_date, done: data.done_at != null } : null);
  }, [reminderId]);
  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);
  return reminder;
}
