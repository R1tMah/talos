import type { Db } from "../Db";
import { rpc } from "../rpc";

/** Money spent. `foodLogId` links it to a food entry, so the two are undone and moved together. */
export const saveSpending = (db: Db, a: { date: unknown; amount: unknown; what: unknown; category: unknown; foodLogId?: string }, tool: string) =>
  rpc(db, "log_spending", {
    p_date: a.date, p_amount: a.amount, p_what: a.what, p_category: a.category, p_tool: tool,
    ...(a.foodLogId ? { p_food_log_id: a.foodLogId } : {}),
  });
