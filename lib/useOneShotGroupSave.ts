"use client";

import { useCallback } from "react";
import { createClient } from "@/utils/supabase/client";
import type { DashboardDraft } from "./dashboardDraft";
import { editDraftGroup } from "./editDraftGroup";
import { oneShotGroupChange } from "./oneShotGroupChange";
import type { TrackerGroup } from "./trackerGroup";
import { ungroupDraftGroup } from "./ungroupDraftGroup";
import type { GroupValues } from "./useGroupActions";

/**
 * Editing and ungrouping a group outside a dashboard edit, each saved at once in one
 * save_dashboard_layout call (lib/oneShotGroupChange.ts). Answers true when it saved; the groups
 * are then read back and `replaceOrder` gets the saved order.
 */
export function useOneShotGroupSave({ order, groups, customJournalIds, reload, replaceOrder }: {
  order: string[] | null;
  groups: TrackerGroup[] | null;
  customJournalIds: readonly string[];
  reload: () => Promise<boolean>;
  replaceOrder: (order: string[]) => void;
}) {
  const save = useCallback(async (change: (d: DashboardDraft) => DashboardDraft) => {
    if (!order || !groups) return false;
    const next = oneShotGroupChange(order, groups, change);
    if (!next) return true;
    try {
      const { error } = await createClient().rpc("save_dashboard_layout", next.args);
      if (error) return false;
    } catch {
      return false;
    }
    replaceOrder(next.order);
    await reload().catch(() => false);
    return true;
  }, [order, groups, reload, replaceOrder]);

  return {
    edit: useCallback((id: string, v: GroupValues) => save((d) => editDraftGroup(d, id, v, customJournalIds)), [save, customJournalIds]),
    ungroup: useCallback((id: string) => save((d) => ungroupDraftGroup(d, id, customJournalIds)), [save, customJournalIds]),
  };
}
