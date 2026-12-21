"use client";

import { useEffect } from "react";
import { createClient } from "@/utils/supabase/client";
import { lastKnown } from "./lastKnown";
import { useLastKnownRead } from "./useLastKnownRead";

// Bump the version whenever the summary changes shape.
const store = lastKnown<{ sealed: number; next: string | null; opened: number; lastOpened: string | null }>("talos.cache.lettersSummary", { version: 1 });

/**
 * Future letters: how many are sealed and when the next unlocks, and how many are open and when
 * the latest did (dates only, never text). The last known answer (lib/lastKnown.ts) until the read
 * lands; "failed" only when the read failed and there's nothing to show instead.
 */
export function useLettersSummary() {
  const { data, failed, run } = useLastKnownRead(store);
  useEffect(() => {
    void run(async () => {
      const { data, error } = await createClient().from("future_letters").select("deliver_at, opened_at").order("deliver_at");
      if (error) throw error;
      const sealed = data.filter((l) => !l.opened_at);
      const opened = data.map((l) => l.opened_at).filter((d): d is string => !!d).sort();
      return { sealed: sealed.length, next: sealed[0]?.deliver_at ?? null, opened: opened.length, lastOpened: opened.at(-1) ?? null };
    });
  }, [run]);
  return data ?? (failed ? ("failed" as const) : null);
}
