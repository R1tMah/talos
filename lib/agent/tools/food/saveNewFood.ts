import type { Db } from "../Db";
import { rpc } from "../rpc";

/** A new library food (one serving with fixed macros). { status: "conflict" } when the name is taken. */
export const saveNewFood = (
  db: Db,
  a: { name: unknown; aliases: unknown; serving_amount: unknown; serving_unit: unknown; calories: unknown; protein_g: unknown },
  tool: string,
) =>
  rpc(db, "save_food", {
    p_name: a.name, p_aliases: a.aliases, p_serving_amount: a.serving_amount, p_serving_unit: a.serving_unit,
    p_calories: a.calories, p_protein_g: a.protein_g, p_tool: tool,
  });
