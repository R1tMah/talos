"use client";

import { useCallback, useEffect } from "react";
import { createClient } from "@/utils/supabase/client";
import { lastKnown } from "../lastKnown";
import { useDataChanged } from "../undo";
import { useLastKnownRead } from "../useLastKnownRead";
import type { RecurringReminder } from "./RecurringReminder";
import { recurringFromRow } from "./recurringFromRow";

// Bump the version whenever RecurringReminder changes shape.
const store = lastKnown<RecurringReminder[]>("talos.cache.recurringReminders", { version: 1 });

/** Every live recurring reminder, the soonest next copy first; the last known list until the read lands. */
export function useRecurringReminders(enabled = true) {
  const { data: rows, failed, run } = useLastKnownRead(store);

  const reload = useCallback(async () => {
    if (!enabled) return;
    await run(async () => {
      const res = await createClient().from("open_recurring_reminders").select("*");
      if (res.error) throw res.error;
      return res.data.map(recurringFromRow);
    });
  }, [enabled, run]);

  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);

  return { rows: enabled ? rows : null, failed, reload };
}
