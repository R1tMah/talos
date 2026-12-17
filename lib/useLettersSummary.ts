"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";

/** Future letters: how many are sealed and when the next unlocks, and how many are open and when the latest did (dates only, never text). */
export function useLettersSummary() {
  const [v, setV] = useState<{ sealed: number; next: string | null; opened: number; lastOpened: string | null } | "failed" | null>(null);
  useEffect(() => {
    createClient().from("future_letters").select("deliver_at, opened_at").order("deliver_at")
      .then(({ data, error }) => {
        if (error) return setV("failed");
        const sealed = data.filter((l) => !l.opened_at);
        const opened = data.map((l) => l.opened_at).filter((d): d is string => !!d).sort();
        setV({ sealed: sealed.length, next: sealed[0]?.deliver_at ?? null, opened: opened.length, lastOpened: opened.at(-1) ?? null });
      });
  }, []);
  return v;
}
