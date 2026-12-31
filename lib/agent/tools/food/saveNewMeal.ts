import type { Db } from "../Db";
import { rpc } from "../rpc";

/** A new saved meal (one portion with fixed macros). { status: "conflict" } when the name is taken. */
export const saveNewMeal = (
  db: Db, a: { name: unknown; aliases: unknown; unit: unknown; calories: unknown; protein_g: unknown }, tool: string,
) =>
  rpc(db, "save_meal", {
    p_name: a.name, p_aliases: a.aliases, p_portion_unit: a.unit, p_calories: a.calories, p_protein_g: a.protein_g, p_tool: tool,
  });
