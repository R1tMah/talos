import type { Db } from "../Db";
import { rpc } from "../rpc";

/** A one-off entry with the macros as given. */
export const saveTypedFood = (
  db: Db,
  a: { date: unknown; description: unknown; calories: unknown; protein_g: unknown; carbs_g?: unknown; fat_g?: unknown },
  tool: string,
) =>
  rpc(db, "log_food", {
    p_date: a.date, p_description: a.description, p_calories: a.calories, p_protein_g: a.protein_g,
    p_carbs_g: a.carbs_g ?? null, p_fat_g: a.fat_g ?? null, p_tool: tool,
  });
