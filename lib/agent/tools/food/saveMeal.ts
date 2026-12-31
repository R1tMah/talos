import type { Database, Json } from "@/lib/database.types";
import type { Change } from "@/lib/types";
import { foodWarnings } from "@/lib/validate";
import type { MissingField } from "../../cards";
import type { Check } from "../Check";
import type { Commit } from "../Commit";
import type { Resolved } from "../Resolved";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { g } from "../g";
import { norm } from "../norm";
import { rpc } from "../rpc";
import { typed } from "../typed";
import type { ItemIn } from "./ItemIn";
import type { LibFood } from "./LibFood";
import type { MealItemOut } from "./MealItemOut";
import type { SavedMeal } from "./SavedMeal";
import { bareProteinG } from "./bareProteinG";
import { countName } from "./countName";
import { itemSchema } from "./itemSchema";
import { listOf } from "./listOf";
import { logFood } from "./logFood";
import { pickFood } from "./pickFood";
import { saveNewMeal } from "./saveNewMeal";
import { servingsOf } from "./servingsOf";

type MealRow = Database["public"]["Tables"]["saved_meals"]["Row"];

/** The owner's ingredient list resolved against the food list, or why it can't be. */
function itemsFrom(list: ItemIn[], foods: LibFood[]): { food: LibFood; servings: number }[] | string {
  const out: { food: LibFood; servings: number }[] = [];
  for (const it of list) {
    const f = pickFood(String(it.food ?? ""), foods, "your food list");
    if (typeof f === "string") return `${f} Save it as a food first.`;
    if (out.some((x) => x.food.id === f.id)) return `${f.name} is listed twice.`;
    out.push({ food: f, servings: servingsOf(it.servings, 1) });
  }
  return out;
}

const itemsText = (items: { name: string; servings: number }[]) => items.map((x) => countName(x.servings, x.name)).join(", ") || "none";

export const saveMeal: ToolDef = {
  name: "save_meal",
  display: "Save meal",
  definition: {
    name: "save_meal",
    description:
      "Create a saved meal, or change one, e.g. 'save chicken breast as 47 cal 9g protein per oz', " +
      "'flatbread pizza is 320 cal now', 'add alias cb to chicken breast', 'save my usual bowl: rice, chicken, beans'. " +
      "A saved meal is one portion with fixed macros, optionally made of foods from the food list. " +
      "Not for logging what the owner ate.",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["name", "aliases", "unit", "calories", "protein_g", "items", "confidence"],
      properties: {
        name: { type: "string", description: "The meal's name as the owner wrote it." },
        aliases: { type: "array", items: { type: "string" }, description: "Other names the owner gave for it. Empty if none." },
        unit: { type: ["string", "null"], description: "What one portion is, e.g. 'oz', 'scoop', 'serving'. Null if not said." },
        calories: { type: ["number", "null"], description: "Calories per portion the owner typed. Null if not typed." },
        protein_g: { type: ["number", "null"], description: "Protein grams per portion the owner typed. Null if not typed." },
        items: {
          type: "array",
          items: itemSchema("Servings of it per portion ('double chicken' = 2). Null = 1."),
          description: "The meal's ingredients from the food list, only if the owner lists them. Empty if not.",
        },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const name = String(input.name ?? "").trim();
    if (!name) return { status: "invalid", detail: "No meal named." };
    const calories = typed(input.calories, ctx.text) ? Math.round(input.calories as number) : null;
    const protein = typed(input.protein_g, ctx.text) ? (input.protein_g as number) : bareProteinG(ctx.text, [calories]);
    const unit = typeof input.unit === "string" && input.unit.trim() ? input.unit.trim() : null;
    const aliases = (Array.isArray(input.aliases) ? input.aliases : []).map((a) => String(a).trim().toLowerCase()).filter(Boolean);

    const listed = listOf(input.items);
    const items = itemsFrom(listed, ctx.foods);
    if (typeof items === "string") return { status: "invalid", detail: items };
    const itemsOut: MealItemOut[] | null = listed.length ? items.map((x) => ({ food_id: x.food.id, servings: x.servings })) : null;
    const byId = new Map(ctx.foods.map((f) => [f.id, f]));
    const named = (list: { foodId: string; servings: number }[]) => list.map((i) => ({ name: byId.get(i.foodId)?.name ?? "Unknown food", servings: i.servings }));

    // Ingredient totals, from the stored foods, for a new meal whose numbers weren't typed.
    let fromItems: { cal: number; p: number } | null = null;
    if (items.length) {
      const { data } = await ctx.db.from("foods").select("id, calories, protein_g").in("id", items.map((x) => x.food.id));
      if (!data) return { status: "invalid", detail: "Couldn't load the foods." };
      fromItems = items.reduce((t, x) => {
        const f = data.find((d) => d.id === x.food.id)!;
        return { cal: t.cal + f.calories * x.servings, p: t.p + Number(f.protein_g) * x.servings };
      }, { cal: 0, p: 0 });
      fromItems = { cal: Math.round(fromItems.cal), p: Math.round(fromItems.p * 10) / 10 };
    }

    const names = (m: SavedMeal) => [m.name, ...m.aliases].map(norm);
    const exact = ctx.meals.find((m) => names(m).includes(norm(name)));
    // A partial name ("flatbread pizza" for "Flatbread pizza homemade") might mean an
    // existing meal: the owner picks, never code.
    const partial = exact ? [] : ctx.meals.filter((m) => names(m).some((n) => n.length >= 3 && (n.includes(norm(name)) || norm(name).includes(n))));

    const editOf = async (existing: SavedMeal): Promise<Check> => {
      // Edit: only what the owner said changes; always confirmed before it's written.
      // Ingredients never rewrite the meal's own totals.
      const { data } = await ctx.db.from("saved_meals").select("*").eq("id", existing.id).single();
      if (!data) return { status: "invalid", detail: `Couldn't load ${existing.name}.` };
      const after = {
        name: data.name,
        aliases: [...new Set([...data.aliases, ...aliases.filter((a) => a !== norm(data.name))])],
        portion_unit: unit ?? data.portion_unit,
        calories: calories ?? data.calories,
        protein_g: protein ?? Number(data.protein_g),
        items: itemsOut,
      };
      const fields: [string, string][] = [["Meal", data.name]];
      if (calories != null) fields.push(["Calories", String(calories)]);
      if (protein != null) fields.push(["Protein", `${protein} g`]);
      if (unit) fields.push(["Per", unit]);
      if (after.aliases.length !== data.aliases.length) fields.push(["Aliases", after.aliases.join(", ")]);
      const ingredients = itemsOut ? { from: itemsText(named(existing.items)), to: itemsText(items.map((x) => ({ name: x.food.name, servings: x.servings }))) } : null;
      if (ingredients && ingredients.from !== ingredients.to) fields.push(["Ingredients", ingredients.to]);
      if (fields.length === 1) return { status: "invalid", detail: `Nothing to change on ${data.name}.` };
      fields[0] = ["Change", data.name];
      return { status: "ready", resolved: { mode: "update", id: data.id, before: data as unknown as Json, after, ingredients }, fields, warnings: [] };
    };

    if (exact) return editOf(exact);

    const cal = calories ?? fromItems?.cal ?? null;
    const p = protein ?? fromItems?.p ?? null;
    const resolved: Resolved = { mode: "create", name, aliases, unit: unit ?? "serving", calories: cal, protein_g: p, items: itemsOut };
    const missing: MissingField[] = [];
    if (cal == null) missing.push({ name: "calories", label: "Calories per portion" });
    if (p == null) missing.push({ name: "protein_g", label: "Protein (g) per portion" });
    const fields: [string, string][] = [
      ["New meal", name], ["Per", unit ?? "serving"],
      ["Calories", `${cal}${calories == null && fromItems ? " (from ingredients)" : ""}`],
      ["Protein", `${p} g${protein == null && fromItems ? " (from ingredients)" : ""}`],
    ];
    if (items.length) fields.push(["Ingredients", itemsText(items.map((x) => ({ name: x.food.name, servings: x.servings })))]);
    if (aliases.length) fields.push(["Aliases", aliases.join(", ")]);
    const create: Check = missing.length
      ? { status: "missing", resolved, title: `Save "${name}"`, missing }
      : { status: "ready", resolved, fields, warnings: foodWarnings(cal!, p!) };
    if (!partial.length) return create;

    const options: { resolved: Resolved; fields: [string, string][] }[] = [];
    for (const m of partial.slice(0, 3)) {
      const e = await editOf(m);
      if (e.status === "ready") options.push({ resolved: e.resolved, fields: e.fields });
    }
    if (create.status === "ready" && options.length < 3) options.push({ resolved: create.resolved, fields: create.fields });
    return options.length ? { status: "ambiguous", options } : create;
  },
  fill: (r, values) => logFood.fill!(r, values),
  async commit(r, db) {
    if (r.mode === "update") {
      const before = r.before as unknown as MealRow;
      const after = r.after as { name: string; aliases: string[]; portion_unit: string; calories: number; protein_g: number; items: MealItemOut[] | null };
      const ingredients = r.ingredients as { from: string; to: string } | null;
      const changes: Change[] = [];
      if (after.calories !== before.calories) changes.push({ field: "Calories", from: String(before.calories), to: String(after.calories) });
      if (after.protein_g !== Number(before.protein_g)) changes.push({ field: "Protein", from: `${g(before.protein_g)} g`, to: `${g(after.protein_g)} g` });
      if (after.portion_unit !== before.portion_unit) changes.push({ field: "Per", from: before.portion_unit, to: after.portion_unit });
      if (after.aliases.join(",") !== before.aliases.join(",")) changes.push({ field: "Aliases", from: before.aliases.join(", ") || "–", to: after.aliases.join(", ") });
      if (ingredients && ingredients.from !== ingredients.to) changes.push({ field: "Ingredients", from: ingredients.from, to: ingredients.to });
      return { status: "confirm", title: `Change ${before.name}?`, changes, tool: "update_meal", resolved: { id: before.id, ...after } };
    }
    const out = await saveNewMeal(db, { name: r.name, aliases: r.aliases, unit: r.unit, calories: r.calories, protein_g: r.protein_g }, "save_meal");
    if (out?.status === "conflict") return { status: "failed", detail: `A saved meal named "${r.name}" already exists.` };
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const row = out.row;
    const saved: Commit = { status: "saved", label: `Saved meal ${row.name}: ${row.calories} cal, ${g(row.protein_g)} g protein per ${row.portion_unit}`, actionId: out.action_id ?? null };
    const items = r.items as MealItemOut[] | null;
    if (items?.length) {
      const set = await rpc(db, "set_meal_items", { p_meal_id: row.id, p_items: items, p_tool: "save_meal" });
      saved.also = [{ label: set?.status === "saved" ? `${items.length} ingredients tagged on ${row.name}` : `Failed: ingredients for ${row.name} weren't saved.`, actionId: null }];
    }
    return saved;
  },
};
