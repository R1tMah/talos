"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import type { TabKey } from "./tabs";
import { dataChanged, useDataChanged } from "./undo";

/**
 * The archived tabs, from the settings row. `archived` is null until the first read
 * succeeds; a later failed read keeps the last good set, so tabs don't reappear. Callers
 * that list tabs show `failed` instead of treating null as "nothing archived".
 */
export function useArchivedTabs() {
  const [archived, setArchived] = useState<Set<TabKey> | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    const { data, error } = await createClient().from("settings").select("archived_tabs").eq("id", 1).single();
    setFailed(!!error);
    if (!error) setArchived(new Set(data.archived_tabs as TabKey[]));
  }, []);

  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);

  return { archived, failed, reload };
}

/** Archives or unarchives a tab. Every open screen reloads so cards and bars update together. */
export async function setTabArchived(tab: TabKey, archived: boolean): Promise<boolean> {
  const { data, error } = await createClient().rpc("set_tab_archived", { p_tab: tab, p_archived: archived });
  const status = (data as { status?: string } | null)?.status;
  if (error || (status !== "saved" && status !== "unchanged")) return false;
  dataChanged();
  return true;
}
