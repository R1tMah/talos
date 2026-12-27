"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { lastKnown } from "./lastKnown";
import { mergeCardIds } from "./mergeCardIds";
import { useLastKnownRead } from "./useLastKnownRead";

/**
 * The saved dashboard order. With `cached`, it starts from the last known order (lib/lastKnown.ts),
 * for Home to draw at once; writes that build on the order wait for `fresh`. Screens that save a
 * new order from this one leave `cached` off, so they never start from an old one.
 */
export function useDashboardOrder({ cached = false }: { cached?: boolean } = {}) {
  // 2: merged cards (lib/MERGED_CARDS.ts) are read as their new card, so an order cached before that is dropped.
  // 3: LeetCode and the mocks merged into Preparation.
  const [store] = useState(() => lastKnown<string[]>(cached ? "talos.cache.dashboardOrder" : null, { version: 3 }));
  const { data: order, failed, fresh, run } = useLastKnownRead(store);

  useEffect(() => {
    void run(async () => {
      const { data, error } = await createClient().from("dashboard_order").select("card_ids").maybeSingle();
      if (error) throw error;
      return mergeCardIds(data?.card_ids ?? []);
    });
  }, [run]);

  const save = useCallback(async (next: string[]) => {
    try {
      const { error } = await createClient().from("dashboard_order")
        .upsert({ card_ids: next }).select("card_ids").single();
      if (error) throw error;
      store.set(next);
      return true;
    } catch {
      return false;
    }
  }, [store]);

  // For a write that already saved the order (a group change): show it without saving again.
  return { order, failed, fresh, save, replace: store.set };
}
