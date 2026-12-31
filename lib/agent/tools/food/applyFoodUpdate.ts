import type { ToolDef } from "../ToolDef";
import { g } from "../g";
import { rpc } from "../rpc";
import { perText } from "./perText";

/** Only reachable from save_food's confirm card. */
export const applyFoodUpdate: ToolDef = {
  name: "apply_food_update",
  display: "Save food",
  async commit(r, db) {
    const out = await rpc(db, "update_food", {
      p_id: r.id, p_name: r.name, p_aliases: r.aliases, p_serving_amount: r.serving_amount, p_serving_unit: r.serving_unit,
      p_calories: r.calories, p_protein_g: r.protein_g, p_tool: "save_food",
    });
    if (out?.status === "conflict") return { status: "failed", detail: `A food named "${r.name}" already exists.` };
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const row = out.row;
    return { status: "saved", label: `Food ${row.name}: ${row.calories} cal, ${g(row.protein_g)} g protein ${perText(row.serving_amount, row.serving_unit)}`, actionId: out.action_id ?? null };
  },
};
