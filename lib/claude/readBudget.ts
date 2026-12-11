import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Budget } from "./Budget";
import { PRICES } from "./PRICES";

const LONG_ABOVE = Object.fromEntries(Object.entries(PRICES).flatMap(([model, p]) => (p.longAbove != null ? [[model, p.longAbove]] : [])));

/** The caller's budget, or `userId`'s (the owner only). Throws when it can't be read. */
export async function readBudget(db: SupabaseClient<Database>, userId?: string): Promise<Budget> {
  const { data, error } = await db.rpc("api_budget", { p_user: userId, p_long_above: LONG_ABOVE });
  if (error || !data) throw new Error(`couldn't read the Claude budget: ${error?.message ?? "no data"}`);
  return data as unknown as Budget;
}
