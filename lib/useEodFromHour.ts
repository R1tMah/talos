"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { useDataChanged } from "./undo";

/**
 * The hour the EOD button appears (settings.eod_from_hour). `hour` is null until the read
 * succeeds; a save in Settings reloads it everywhere through dataChanged.
 */
export function useEodFromHour() {
  const [hour, setHour] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    const { data, error } = await createClient().from("settings").select("eod_from_hour").eq("id", 1).single();
    setFailed(!!error);
    if (!error) setHour(data.eod_from_hour);
  }, []);

  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);

  return { hour, failed, reload };
}
