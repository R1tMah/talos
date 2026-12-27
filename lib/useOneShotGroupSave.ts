"use client";

import { useCallback } from "react";
import { createClient } from "@/utils/supabase/client";
import type { CardNameChange } from "./CardNameChange";
import type { DashboardDraft } from "./dashboardDraft";
import { editDraftGroup } from "./editDraftGroup";
import type { CardConfig } from "./homeCards";
import { homeCardsCache } from "./homeCardsCache";
import { saveOneShotGroup } from "./saveOneShotGroup";
import type { TrackerGroup } from "./trackerGroup";
import { ungroupDraftGroup } from "./ungroupDraftGroup";
import type { GroupValues } from "./useGroupActions";

async function readHomeCards(): Promise<CardConfig> {
  const { data, error } = await createClient().from("home_cards").select("rows").eq("id", 1).maybeSingle();
  if (error) throw error;
  const rows = data?.rows;
  return rows && typeof rows === "object" && !Array.isArray(rows) ? (rows as CardConfig) : {};
}

/**
 * Editing and ungrouping a group outside a dashboard edit, each saved at once in one
 * save_dashboard_layout call (lib/saveOneShotGroup.ts), with any names the sheet changed. Answers
 * true when it saved; the groups are then read back, `replaceOrder` gets the saved order, and
 * Home's remembered picks get the new names.
 */
export function useOneShotGroupSave({ order, groups, customJournalIds, reload, replaceOrder }: {
  order: string[] | null;
  groups: TrackerGroup[] | null;
  customJournalIds: readonly string[];
  reload: () => Promise<boolean>;
  replaceOrder: (order: string[]) => void;
}) {
  const save = useCallback(async (change: (d: DashboardDraft) => DashboardDraft, names: readonly CardNameChange[] = []) => {
    if (!order || !groups) return false;
    const saved = await saveOneShotGroup({
      order, groups, change, names, readHomeCards,
      write: async (args) => !(await createClient().rpc("save_dashboard_layout", args)).error,
    });
    if (!saved) return false;
    replaceOrder(saved.order);
    if (saved.homeCards) homeCardsCache().set(saved.homeCards);
    await reload().catch(() => false);
    return true;
  }, [order, groups, reload, replaceOrder]);

  return {
    edit: useCallback((id: string, v: GroupValues, names: readonly CardNameChange[] = []) => save((d) => editDraftGroup(d, id, v, customJournalIds), names), [save, customJournalIds]),
    ungroup: useCallback((id: string) => save((d) => ungroupDraftGroup(d, id, customJournalIds)), [save, customJournalIds]),
  };
}
