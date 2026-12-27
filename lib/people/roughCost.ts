import { callCost, type UsageRow } from "@/lib/apiUsage";
import type { Json } from "@/lib/database.types";

type ModelUsage = { model: string; calls: number; input_tokens: number; output_tokens: number; cache_creation_input_tokens: number; cache_read_input_tokens: number };

/**
 * An account's Claude cost from owner_user_overview's `usage`. Rough: each model's tokens
 * priced as one call, so the long-prompt rate is missed, and a model with no price adds nothing
 * (`unpriced`). Good enough to spot a spike.
 */
export function roughCost(usage: Json): { cost: number; calls: number; unpriced: boolean } {
  const rows = Array.isArray(usage) ? (usage as unknown as ModelUsage[]) : [];
  let cost = 0;
  let unpriced = false;
  for (const m of rows) {
    const c = callCost({ ...(m as unknown as UsageRow), created_at: "" });
    if (c == null) unpriced = true;
    else cost += c;
  }
  return { cost, calls: rows.reduce((s, m) => s + m.calls, 0), unpriced };
}
