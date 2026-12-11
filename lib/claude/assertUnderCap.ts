import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Budget } from "./Budget";
import { overCap } from "./overCap";
import { OverCapError } from "./OverCapError";
import { readBudget } from "./readBudget";

/**
 * The budget of the user `db` acts as; OverCapError when they're over a cap. callClaude runs it
 * before every call; a route that saves something before calling Claude (a curriculum, a mock)
 * runs it first too, so it refuses before saving. Throws when the budget can't be read.
 */
export async function assertUnderCap(db: SupabaseClient<Database>): Promise<Budget> {
  const budget = await readBudget(db);
  const over = overCap(budget);
  if (over) {
    console.warn(`[claude] user ${budget.user_id} is over their ${over === "day" ? "daily" : "monthly"} cap; call refused`);
    throw new OverCapError(budget, over);
  }
  return budget;
}
