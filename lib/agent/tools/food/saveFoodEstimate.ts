import type { Db } from "../Db";
import { rpc } from "../rpc";

/** A confirmed food estimate (midpoint + range + is_estimate = true). */
export const saveFoodEstimate = (
  db: Db,
  a: { date: unknown; description: unknown; calories_low: unknown; calories_high: unknown; protein_low: unknown; protein_high: unknown; carbs_g?: unknown; fat_g?: unknown },
  tool: string,
) =>
  rpc(db, "log_food_estimate", {
    p_date: a.date, p_description: a.description,
    p_calories_low: a.calories_low, p_calories_high: a.calories_high,
    p_protein_low: a.protein_low, p_protein_high: a.protein_high,
    ...(a.carbs_g != null || a.fat_g != null ? { p_macros: { carbs: a.carbs_g ?? null, fat: a.fat_g ?? null } } : {}),
    p_tool: tool,
  });
