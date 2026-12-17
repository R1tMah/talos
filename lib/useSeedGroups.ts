"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import type { Json } from "./database.types";
import { SEED_MARKER, seedPlan } from "./seedGroups";
import type { TrackerGroup } from "./trackerGroup";

/**
 * The first Home load of an account turns the old multi-tab screens into groups (lib/seedGroups.ts).
 * It waits for everything the plan depends on, runs once per page load, and saves each group
 * through save_tracker_group with the order, like any group change. If a step fails, most likely
 * because another device got there first (a card can only be in one group), nothing is shown: the
 * order and groups are read again, and whatever state they're in is what Home shows. Only a
 * finished run saves the marker, so a run that stopped halfway continues on the next load.
 * `pending` is true until it's done, so Home doesn't flash the unseeded cards first.
 */
export function useSeedGroups({ ready, order, groups, customJournalIds, canHave, replaceOrder, reloadGroups }: {
  ready: boolean;
  order: string[] | null;
  groups: TrackerGroup[] | null;
  customJournalIds: string[];
  canHave: (card: string) => boolean;
  replaceOrder: (next: string[]) => void;
  reloadGroups: () => Promise<boolean>;
}) {
  const [finished, setFinished] = useState(false);
  const started = useRef(false);
  const needed = !!order && !order.includes(SEED_MARKER);

  useEffect(() => {
    if (!ready || !order || !groups || !needed || started.current) return;
    started.current = true;
    const supabase = createClient();
    void (async () => {
      try {
        const plan = seedPlan({ order, groups, customJournalIds, canHave, newId: () => crypto.randomUUID() });
        for (const { id, values, order: next } of plan.steps) {
          const { error } = await supabase.rpc("save_tracker_group", {
            p_id: id, p_name: values.name, p_icon: values.icon, p_member_ids: values.memberIds, p_rows: values.rows as Json, p_card_ids: next,
          });
          if (error) throw error;
        }
        if (!plan.steps.length) {
          const { error } = await supabase.from("dashboard_order").upsert({ card_ids: plan.order }).select("card_ids").single();
          if (error) throw error;
        }
        replaceOrder(plan.order);
      } catch {
        // Another device may have seeded already; show whatever is saved now.
        const { data } = await supabase.from("dashboard_order").select("card_ids").maybeSingle().then((r) => r, () => ({ data: null }));
        if (data) replaceOrder(data.card_ids);
      }
      await reloadGroups().catch(() => false);
      setFinished(true);
    })();
  }, [ready, order, groups, needed, customJournalIds, canHave, replaceOrder, reloadGroups]);

  return { pending: needed && !finished };
}
