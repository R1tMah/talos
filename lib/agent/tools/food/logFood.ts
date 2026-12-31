import { fmtDay } from "@/lib/date";
import { foodWarnings, portionWarnings } from "@/lib/validate";
import type { MissingField } from "../../cards";
import type { Commit } from "../Commit";
import type { Resolved } from "../Resolved";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { dateFor } from "../dateFor";
import { daysAgo } from "../daysAgo";
import { g } from "../g";
import { norm } from "../norm";
import { rpc } from "../rpc";
import { typed } from "../typed";
import { verbatim } from "../verbatim";
import type { LibFood } from "./LibFood";
import { bareProteinG } from "./bareProteinG";
import { findFoods } from "./findFoods";
import { foodView } from "./foodView";
import { itemLabel } from "./itemLabel";
import { itemMacros } from "./itemMacros";
import { saveFoodItem } from "./saveFoodItem";
import { saveTypedFood } from "./saveTypedFood";
import { servingsOf } from "./servingsOf";

export const logFood: ToolDef = {
  name: "log_food",
  display: "Food",
  definition: {
    name: "log_food",
    description:
      "Something the owner ate that is not one of their saved meals. If it's in the owner's food list, set food to it and " +
      "servings to how many, and leave the numbers null: code looks them up. Otherwise it's a one-off, e.g. " +
      "'chicken bowl 650 cal 50p' or '320 calories 40gs snack' (a bare grams number is protein): copy calories and protein only if the owner typed the numbers; never estimate them.",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["description", "food", "servings", "calories", "protein_g", "carbs_g", "fat_g", "days_ago", "confidence"],
      properties: {
        description: { type: "string", description: "Short name of the food, in the owner's words." },
        food: { type: ["string", "null"], description: "The food-list name or alias it matches, as the owner wrote it. Null if it isn't in the food list." },
        servings: { type: ["number", "null"], description: "How many servings of the food-list food ('two tortillas' = 2, 'half' = 0.5). Null if not said." },
        calories: { type: ["number", "null"], description: "Calories the owner typed. Null if they didn't type a number." },
        protein_g: { type: ["number", "null"], description: "Grams of protein the owner typed. A grams number with no macro named ('40g', '40gs') is protein. Null if they didn't type a number." },
        carbs_g: { type: ["number", "null"], description: "Grams of carbs the owner typed. Null if not typed." },
        fat_g: { type: ["number", "null"], description: "Grams of fat the owner typed. Null if not typed." },
        days_ago: daysAgo,
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const date = dateFor(input, ctx.today);

    // A food from the library: its stored macros times the servings, computed by the database.
    if (typeof input.food === "string" && input.food.trim()) {
      const servings = servingsOf(input.servings, 1);
      const found = findFoods(input.food, ctx.foods);
      const toOption = (f: LibFood, alias: string | null = null) => ({
        resolved: { mode: "item", date, food_id: f.id, servings, alias } as Resolved,
        fields: [
          ["Food", f.name], ["Servings", `${g(servings)} ${f.unit}`], ["Date", fmtDay(date)],
          ...(alias ? [["Adds alias", alias] as [string, string]] : []),
        ] as [string, string][],
      });
      if (found.exact) return { status: "ready", ...toOption(found.exact), warnings: portionWarnings(servings) };
      // Picking one also saves what the owner typed as an alias, so next time it's exact.
      const said = verbatim(input.food, ctx.text)?.trim().toLowerCase() ?? null;
      if (found.options.length) return { status: "ambiguous", title: "Did you mean…", options: found.options.map((f) => toOption(f, said)) };
      // Not in the library after all: handled as a one-off below.
    }

    const description = String(input.description ?? "").trim();
    if (!description) return { status: "invalid", detail: "No food named." };
    // Numbers the owner didn't type are treated as missing, never as estimates.
    const calories = typed(input.calories, ctx.text) ? Math.round(input.calories as number) : null;
    const carbs = typed(input.carbs_g, ctx.text) ? (input.carbs_g as number) : null;
    const fat = typed(input.fat_g, ctx.text) ? (input.fat_g as number) : null;
    const protein = typed(input.protein_g, ctx.text) ? (input.protein_g as number) : bareProteinG(ctx.text, [calories, carbs, fat]);
    const resolved: Resolved = { mode: "typed", date, description, calories, protein_g: protein, carbs_g: carbs, fat_g: fat };
    const missing: MissingField[] = [];
    if (calories == null) missing.push({ name: "calories", label: "Calories" });
    if (protein == null) missing.push({ name: "protein_g", label: "Protein (g)" });
    if (missing.length) return { status: "missing", resolved, title: `Log "${description}"`, missing };
    const fields: [string, string][] = [["Food", description], ["Calories", String(calories)], ["Protein", `${protein} g`]];
    if (carbs != null) fields.push(["Carbs", `${carbs} g`]);
    if (fat != null) fields.push(["Fat", `${fat} g`]);
    fields.push(["Date", fmtDay(date)]);
    return { status: "ready", resolved, fields, warnings: foodWarnings(calories!, protein!) };
  },
  fill(r, values) {
    const out = { ...r };
    for (const k of ["calories", "protein_g"] as const) {
      if (out[k] != null) continue;
      const v = Number(values[k]);
      if (values[k] === "" || values[k] == null || !Number.isFinite(v) || v < 0) return `${k === "calories" ? "Calories" : "Protein"} must be a number.`;
      out[k] = k === "calories" ? Math.round(v) : v;
    }
    return out;
  },
  async commit(r, db) {
    if (r.mode === "item") {
      const out = await saveFoodItem(db, { date: r.date, foodId: r.food_id, servings: r.servings }, "log_food");
      if (out?.status !== "saved" || !out.row) return { status: "failed" };
      const saved: Commit = { status: "saved", label: itemLabel(out.row), actionId: out.action_id ?? null, view: foodView(out.row, r.date, itemMacros(out.row)) };
      if (typeof r.alias === "string" && r.alias) {
        const { data: food } = await db.from("foods").select("*").eq("id", String(r.food_id)).is("deleted_at", null).single();
        if (food && ![food.name, ...food.aliases].map(norm).includes(norm(r.alias))) {
          const added = await rpc(db, "update_food", {
            p_id: food.id, p_name: food.name, p_aliases: [...food.aliases, r.alias], p_serving_amount: food.serving_amount,
            p_serving_unit: food.serving_unit, p_calories: food.calories, p_protein_g: food.protein_g, p_tool: "log_food",
          });
          if (added?.status === "saved") saved.also = [{ label: `Alias "${r.alias}" for ${food.name}`, actionId: added.action_id ?? null }];
        }
      }
      return saved;
    }
    const out = await saveTypedFood(
      db, { date: r.date, description: r.description, calories: r.calories, protein_g: r.protein_g, carbs_g: r.carbs_g, fat_g: r.fat_g }, "log_food",
    );
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const row = out.row;
    return {
      status: "saved", label: `${row.description}: ${row.calories} cal, ${g(row.protein_g)} g protein`, actionId: out.action_id ?? null,
      view: foodView(row, r.date, `${row.calories} cal · ${g(row.protein_g)} g protein`),
    };
  },
};
