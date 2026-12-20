"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useDataChanged } from "@/lib/undo";
import { createClient } from "@/utils/supabase/client";
import { watchOffStore } from "./watchOffStore";

/**
 * Whether this user's Watch is on (settings.watch_off_at is null): the device's last answer
 * until the fresh read lands, null until a read first succeeds here. A failed read keeps the
 * last answer, so Watch never disappears because a read failed.
 */
export function useWatchOn() {
  const off = useSyncExternalStore(watchOffStore.subscribe, watchOffStore.get, () => null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    const { data, error } = await createClient().from("settings").select("watch_off_at").eq("id", 1).maybeSingle();
    setFailed(!!error || !data);
    if (!error && data) watchOffStore.set(new Set(data.watch_off_at ? ["off"] : []));
  }, []);
  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);
  return { on: off === null ? null : !off.has("off"), failed, reload };
}
