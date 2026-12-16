"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { createClient } from "@/utils/supabase/client";
import { lastKnownSet } from "./lastKnownSet";
import type { TabKey } from "./tabs";
import { dataChanged, useDataChanged } from "./undo";

const store = lastKnownSet<TabKey>("talos.archivedTabs");

/**
 * The archived tabs, from the settings row. `archived` is the last answer on this device
 * (lastKnownSet) until the fresh read lands, and null until a read first succeeds here; a later failed read keeps the last good set, so tabs don't reappear. Callers
 * that list tabs show `failed` instead of treating null as "nothing archived".
 */
export function useArchivedTabs(enabled = true) {
  const archived = useSyncExternalStore(store.subscribe, store.get, () => null);
  const [chessKey, setChessKey] = useState<string | null>();
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    if (!enabled) return;
    const { data, error } = await createClient().from("settings").select("archived_tabs, chess_username, user_id").eq("id", 1).single();
    setFailed(!!error);
    if (!error) setChessKey(data.chess_username?.trim() ? `${data.user_id}:${data.chess_username.trim().toLowerCase()}` : null);
    if (!error) store.set(new Set(data.archived_tabs as TabKey[]));
  }, [enabled]);

  useDataChanged(reload);
  useEffect(() => {
    if (enabled) reload();
  }, [enabled, reload]);

  return { archived, chessKey, failed, reload };
}

/** Archives or unarchives a tab. Every open screen reloads so cards and bars update together. */
export async function setTabArchived(tab: TabKey, archived: boolean): Promise<boolean> {
  const { data, error } = await createClient().rpc("set_tab_archived", { p_tab: tab, p_archived: archived });
  const status = (data as { status?: string } | null)?.status;
  if (error || (status !== "saved" && status !== "unchanged")) return false;
  dataChanged();
  return true;
}
