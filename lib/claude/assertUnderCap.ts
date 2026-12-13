import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Budget } from "./Budget";
import { overCap } from "./overCap";
import { AiOffError } from "./AiOffError";
import { OverCapError } from "./OverCapError";
import { readBudget } from "./readBudget";
import { OWNER_ID } from "@/lib/ownerId";

/**
 * The budget of the user `db` acts as; AiOffError when the owner switched their AI off, and
 * OverCapError when they're over a cap. A budget that doesn't say AI is on (an api_budget from
 * before 20261213170000) refuses too, so no-AI mode fails closed. callClaude runs it
 * before every call; a route that saves something before calling Claude (a curriculum, a mock)
 * runs it first too, so it refuses before saving. Throws when the budget can't be read, except
 * for the owner: they're never capped, so a failed read (say, api_budget missing after a deploy
 * that beat `db push`) mustn't take their Claude features down with everyone else's.
 */
export async function assertUnderCap(db: SupabaseClient<Database>): Promise<Budget> {
  let budget: Budget;
  try {
    budget = await readBudget(db);
  } catch (e) {
    const { data: owner } = await db.rpc("is_owner");
    if (owner !== true) throw e;
    console.error(`[claude] owner's budget unreadable, calling anyway: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
    budget = { user_id: OWNER_ID, owner: true, timezone: "", custom: false, daily_cap: null, monthly_cap: null, day_start: "", day_end: "", month_start: "", month_end: "", usage: [], ai_enabled: true };
  }
  if (!budget.owner && budget.ai_enabled !== true) {
    console.warn(`[claude] user ${budget.user_id} has AI off; call refused`);
    throw new AiOffError();
  }
  const over = overCap(budget);
  if (over) {
    console.warn(`[claude] user ${budget.user_id} is over their ${over === "day" ? "daily" : "monthly"} cap; call refused`);
    throw new OverCapError(budget, over);
  }
  return budget;
}
