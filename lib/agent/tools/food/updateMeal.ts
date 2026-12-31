import type { Commit } from "../Commit";
import type { ToolDef } from "../ToolDef";
import { g } from "../g";
import { rpc } from "../rpc";
import type { MealItemOut } from "./MealItemOut";

/** Only reachable from a confirm card ("Change Flatbread pizza?"). */
export const updateMeal: ToolDef = {
  name: "update_meal",
  display: "Save meal",
  async commit(r, db) {
    const out = await rpc(db, "update_meal", {
      p_id: r.id, p_name: r.name, p_aliases: r.aliases, p_portion_unit: r.portion_unit,
      p_calories: r.calories, p_protein_g: r.protein_g, p_carbs_g: null, p_fat_g: null, p_tool: "save_meal",
    });
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const row = out.row;
    const saved: Commit = { status: "saved", label: `Saved meal ${row.name}: ${row.calories} cal, ${g(row.protein_g)} g protein per ${row.portion_unit}`, actionId: out.action_id ?? null };
    const items = r.items as MealItemOut[] | null | undefined;
    if (items) {
      const set = await rpc(db, "set_meal_items", { p_meal_id: r.id, p_items: items, p_tool: "save_meal" });
      saved.also = [{ label: set?.status === "saved" ? `Ingredients updated on ${row.name}` : `Failed: ingredients for ${row.name} weren't saved.`, actionId: null }];
    }
    return saved;
  },
};
