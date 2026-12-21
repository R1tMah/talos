"use client";

import { useCallback, useEffect } from "react";
import { createClient } from "@/utils/supabase/client";
import { lastKnown } from "./lastKnown";
import { useDataChanged } from "./undo";
import { useLastKnownRead } from "./useLastKnownRead";

// Bump the version whenever the summary changes shape.
const store = lastKnown<{ current: { name: string; starts_on: string | null; ends_on: string | null } | null; count: number }>("talos.cache.seasonSummary", { version: 1 });

/**
 * The current season (the newest) and how many there are, for the season card atop Home and
 * onboarding's dashboard. The last known answer (lib/lastKnown.ts) until the read lands; "failed"
 * only when the read failed and there's nothing to show instead.
 */
export function useSeasonSummary() {
  const { data, failed, run } = useLastKnownRead(store);
  const reload = useCallback(() => {
    void run(async () => {
      const { data, count, error } = await createClient().from("seasons").select("name, starts_on, ends_on", { count: "exact" }).is("deleted_at", null).order("position", { ascending: false }).limit(1);
      if (error) throw error;
      return { current: data[0] ?? null, count: count ?? data.length };
    });
  }, [run]);
  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);
  return data ?? (failed ? ("failed" as const) : null);
}
