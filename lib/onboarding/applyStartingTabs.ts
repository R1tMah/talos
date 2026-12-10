"use client";

import { ARCHIVABLE } from "@/lib/tabs";
import { dataChanged } from "@/lib/undo";
import { createClient } from "@/utils/supabase/client";

/**
 * Shows the tabs the season's goals picked and archives the rest, through the same function
 * as Settings > Tabs. Long Term stays shown: the new season lives there. Weight and Nutrition
 * can't be archived, so they're always on. One dataChanged() at the end rather than one per tab.
 */
export async function applyStartingTabs(tabs: string[]): Promise<boolean> {
  const db = createClient();
  const results = await Promise.all(
    ARCHIVABLE.map(({ key }) => db.rpc("set_tab_archived", { p_tab: key, p_archived: key !== "longterm" && !tabs.includes(key), p_tool: "onboarding" })),
  );
  dataChanged();
  return results.every(({ data, error }) => {
    const status = (data as { status?: string } | null)?.status;
    return !error && (status === "saved" || status === "unchanged");
  });
}
