import type { Db } from "../Db";
import { rpc } from "../rpc";

/** A library food: its macros times the servings, computed by the database. */
export const saveFoodItem = (db: Db, a: { date: unknown; foodId: unknown; servings: unknown }, tool: string) =>
  rpc(db, "log_food_item", { p_date: a.date, p_food_id: a.foodId, p_servings: a.servings, p_tool: tool });
