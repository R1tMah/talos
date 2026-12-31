import type { Database, Json } from "@/lib/database.types";
import type { Change } from "@/lib/types";
import { foodWarnings } from "@/lib/validate";
import type { MissingField } from "../../cards";
import type { Check } from "../Check";
import type { Resolved } from "../Resolved";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { g } from "../g";
import { norm } from "../norm";
import { typed } from "../typed";
import type { LibFood } from "./LibFood";
import { bareProteinG } from "./bareProteinG";
import { findFoods } from "./findFoods";
import { logFood } from "./logFood";
import { perText } from "./perText";
import { saveNewFood } from "./saveNewFood";

type FoodRow = Database["public"]["Tables"]["foods"]["Row"];

export const saveFood: ToolDef = {
  name: "save_food",
  display: "Save food",
  definition: {
    name: "save_food",
    description:
      "Add a single food to the owner's food list (one serving with fixed macros), or change one, e.g. " +
      "'save egg as 70 cal 6g protein', 'side tortilla is 300 cal now', 'add alias guac to Chipotle Guacamole'. " +
      "Not for logging what the owner ate, and not for meals made of several foods (that's save_meal).",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["name", "aliases", "serving_amount", "serving_unit", "calories", "protein_g", "confidence"],
      properties: {
        name: { type: "string", description: "The food's name as the owner wrote it." },
        aliases: { type: "array", items: { type: "string" }, description: "Other names the owner gave for it. Empty if none." },
        serving_amount: { type: ["number", "null"], description: "Size of one serving if the owner typed it, e.g. 100 for '100 g'. Null if not said." },
        serving_unit: { type: ["string", "null"], description: "Unit of one serving, e.g. 'g', 'oz', 'tortilla'. Null if not said." },
        calories: { type: ["number", "null"], description: "Calories per serving the owner typed. Null if not typed." },
        protein_g: { type: ["number", "null"], description: "Protein grams per serving the owner typed. Null if not typed." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const name = String(input.name ?? "").trim();
    if (!name) return { status: "invalid", detail: "No food named." };
    const calories = typed(input.calories, ctx.text) ? Math.round(input.calories as number) : null;
    const amount = typed(input.serving_amount, ctx.text) && (input.serving_amount as number) > 0 ? (input.serving_amount as number) : null;
    const protein = typed(input.protein_g, ctx.text) ? (input.protein_g as number) : bareProteinG(ctx.text, [calories, amount]);
    const unit = typeof input.serving_unit === "string" && input.serving_unit.trim() ? input.serving_unit.trim() : null;
    const aliases = (Array.isArray(input.aliases) ? input.aliases : []).map((a) => String(a).trim().toLowerCase()).filter(Boolean);

    const editOf = async (existing: LibFood): Promise<Check> => {
      const { data } = await ctx.db.from("foods").select("*").eq("id", existing.id).single();
      if (!data) return { status: "invalid", detail: `Couldn't load ${existing.name}.` };
      const after = {
        name: data.name,
        aliases: [...new Set([...data.aliases, ...aliases.filter((a) => a !== norm(data.name))])],
        serving_amount: amount ?? Number(data.serving_amount),
        serving_unit: unit ?? data.serving_unit,
        calories: calories ?? data.calories,
        protein_g: protein ?? Number(data.protein_g),
      };
      const fields: [string, string][] = [["Change", data.name]];
      if (calories != null) fields.push(["Calories", String(calories)]);
      if (protein != null) fields.push(["Protein", `${protein} g`]);
      if (amount != null || unit) fields.push(["Serving", `${g(after.serving_amount)} ${after.serving_unit}`]);
      if (after.aliases.length !== data.aliases.length) fields.push(["Aliases", after.aliases.join(", ")]);
      if (fields.length === 1) return { status: "invalid", detail: `Nothing to change on ${data.name}.` };
      return { status: "ready", resolved: { mode: "update", id: data.id, before: data as unknown as Json, after }, fields, warnings: [] };
    };

    const found = findFoods(name, ctx.foods);
    if (found.exact) return editOf(found.exact);

    const resolved: Resolved = { mode: "create", name, aliases, serving_amount: amount ?? 1, serving_unit: unit ?? "serving", calories, protein_g: protein };
    const missing: MissingField[] = [];
    if (calories == null) missing.push({ name: "calories", label: "Calories per serving" });
    if (protein == null) missing.push({ name: "protein_g", label: "Protein (g) per serving" });
    const fields: [string, string][] = [
      ["New food", name], ["Serving", `${g(amount ?? 1)} ${unit ?? "serving"}`], ["Calories", String(calories)], ["Protein", `${protein} g`],
    ];
    if (aliases.length) fields.push(["Aliases", aliases.join(", ")]);
    const create: Check = missing.length
      ? { status: "missing", resolved, title: `Save food "${name}"`, missing }
      : { status: "ready", resolved, fields, warnings: foodWarnings(calories!, protein!) };

    // A close name ("side tortilla" for "Chipotle Side Tortilla") might mean that food: the owner picks.
    if (!found.options.length) return create;
    const options: { resolved: Resolved; fields: [string, string][] }[] = [];
    for (const f of found.options) {
      const e = await editOf(f);
      if (e.status === "ready") options.push({ resolved: e.resolved, fields: e.fields });
    }
    if (create.status === "ready" && options.length < 3) options.push({ resolved: create.resolved, fields: create.fields });
    return options.length ? { status: "ambiguous", options } : create;
  },
  fill: (r, values) => logFood.fill!(r, values),
  async commit(r, db) {
    if (r.mode === "update") {
      const before = r.before as unknown as FoodRow;
      const after = r.after as { name: string; aliases: string[]; serving_amount: number; serving_unit: string; calories: number; protein_g: number };
      const changes: Change[] = [];
      if (after.calories !== before.calories) changes.push({ field: "Calories", from: String(before.calories), to: String(after.calories) });
      if (after.protein_g !== Number(before.protein_g)) changes.push({ field: "Protein", from: `${g(before.protein_g)} g`, to: `${g(after.protein_g)} g` });
      if (after.serving_amount !== Number(before.serving_amount) || after.serving_unit !== before.serving_unit)
        changes.push({ field: "Serving", from: `${g(before.serving_amount)} ${before.serving_unit}`, to: `${g(after.serving_amount)} ${after.serving_unit}` });
      if (after.aliases.join(",") !== before.aliases.join(",")) changes.push({ field: "Aliases", from: before.aliases.join(", ") || "–", to: after.aliases.join(", ") });
      return { status: "confirm", title: `Change ${before.name}?`, changes, tool: "apply_food_update", resolved: { id: before.id, ...after } };
    }
    const out = await saveNewFood(db, {
      name: r.name, aliases: r.aliases, serving_amount: r.serving_amount, serving_unit: r.serving_unit, calories: r.calories, protein_g: r.protein_g,
    }, "save_food");
    if (out?.status === "conflict") return { status: "failed", detail: `A food named "${r.name}" already exists.` };
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const row = out.row;
    return { status: "saved", label: `Food ${row.name}: ${row.calories} cal, ${g(row.protein_g)} g protein ${perText(row.serving_amount, row.serving_unit)}`, actionId: out.action_id ?? null };
  },
};
