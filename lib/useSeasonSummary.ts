"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { useDataChanged } from "./undo";

/** The current season (the newest) and how many there are, for the season card atop Home and onboarding's dashboard. */
export function useSeasonSummary() {
  const [v, setV] = useState<{ current: { name: string; starts_on: string | null; ends_on: string | null } | null; count: number } | "failed" | null>(null);
  const reload = useCallback(() => {
    createClient().from("seasons").select("name, starts_on, ends_on", { count: "exact" }).is("deleted_at", null).order("position", { ascending: false }).limit(1)
      .then(({ data, count, error }) => setV(error ? "failed" : { current: data[0] ?? null, count: count ?? data.length }));
  }, []);
  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);
  return v;
}
