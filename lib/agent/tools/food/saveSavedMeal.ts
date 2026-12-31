import type { Db } from "../Db";
import { rpc } from "../rpc";

/**
 * A saved meal times the portions. `spend`: a meal linked to a saved spending logs that (its
 * amount, or `spendEach`, × portions), else a priced meal logs its price; linked to the entry.
 */
export const saveSavedMeal = (
  db: Db,
  a: {
    date: unknown; mealId: unknown; portions: unknown; minus: unknown; spend: boolean; spendEach?: number | null; requireAmount?: boolean;
    /** The saved spending `spendEach` was asked for: if the meal's link moved since, nothing is written (link_changed). */
    spendFor?: string | null;
  },
  tool: string,
) =>
  rpc(db, "log_saved_meal", {
    p_date: a.date, p_meal_id: a.mealId, p_portions: a.portions, p_tool: tool, p_minus: a.minus, p_spend: a.spend,
    ...(a.spendEach != null ? { p_spend_amount: a.spendEach } : {}),
    // requireAmount: a linked saved spending with no amount returns missing_amount, writing nothing.
    ...(a.requireAmount ? { p_require_amount: true } : {}),
    ...(a.spendEach != null && a.spendFor ? { p_spend_for: a.spendFor } : {}),
  });
