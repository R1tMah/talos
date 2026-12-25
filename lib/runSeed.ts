import type { SupabaseClient } from "@supabase/supabase-js";
import type { Json } from "./database.types";
import { mergeCardIds } from "./mergeCardIds";
import type { SeedStep } from "./seedGroups";

/**
 * Saves a seed plan: each step is one save_tracker_group call (the group and the order together,
 * in one transaction), then the order alone when there was nothing to group. Answers the order
 * to show afterwards. When a step fails (most likely because another device already put a card in
 * a group, which the function refuses), nothing is thrown or shown: it stops there and answers
 * whatever order is saved now, which is the other device's finished one or the partial one this
 * run reached. Steps are never retried within one load.
 */
export async function runSeed(db: Pick<SupabaseClient, "rpc" | "from">, plan: { steps: SeedStep[]; order: string[] }): Promise<string[] | null> {
  try {
    for (const { id, values, order } of plan.steps) {
      const { error } = await db.rpc("save_tracker_group", {
        p_id: id, p_name: values.name, p_icon: values.icon, p_member_ids: values.memberIds, p_rows: values.rows as Json, p_card_ids: order,
      });
      if (error) throw error;
    }
    if (!plan.steps.length) {
      const { error } = await db.from("dashboard_order").upsert({ card_ids: plan.order }).select("card_ids").single();
      if (error) throw error;
    }
    return plan.order;
  } catch {
    try {
      const { data } = await db.from("dashboard_order").select("card_ids").maybeSingle();
      return data ? mergeCardIds(data.card_ids) : null;
    } catch {
      return null;
    }
  }
}
