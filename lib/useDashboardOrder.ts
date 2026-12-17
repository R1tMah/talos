"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";

export function useDashboardOrder() {
  const [order, setOrder] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data, error } = await createClient().from("dashboard_order").select("card_ids").maybeSingle();
        if (error) throw error;
        if (active) setOrder(data?.card_ids ?? []);
      } catch {
        if (active) setFailed(true);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  const save = useCallback(async (next: string[]) => {
    try {
      const { error } = await createClient().from("dashboard_order")
        .upsert({ card_ids: next }).select("card_ids").single();
      if (error) throw error;
      setOrder(next);
      setFailed(false);
      return true;
    } catch {
      return false;
    }
  }, []);

  // For a write that already saved the order (a group change): show it without saving again.
  return { order, failed, save, replace: setOrder };
}
