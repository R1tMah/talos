// The Claude connector's saved meals and foods (spec: tmp/builders/connector-spec-v2.md, slice 2).
//
// list_saved_foods reads the owner's saved meals and library foods, with the ids log_food's
// saved_id takes. save_saved_food adds a new one through the same database functions chat's
// save_meal and save_food use (saveNewMeal, saveNewFood in lib/agent/tools/food), only once
// the owner has said yes to the numbers, and only numbers they typed. Changing a saved item
// stays in TALOS (chat or the Nutrition tab).

import { exactMatches } from "@/lib/agent/tools/food/exactMatches";
import { saveNewFood } from "@/lib/agent/tools/food/saveNewFood";
import { saveNewMeal } from "@/lib/agent/tools/food/saveNewMeal";
import { fmtNum } from "@/lib/date";
import { foodWarnings } from "@/lib/validate";
import { CONFIRM_TOKEN_PROP, confirmGate } from "./args";
import { loadSaved, type Saved } from "./food";
import type { ConnectorTool, ToolOutcome } from "./types";
import { numberTyped, ownWords } from "./words";

export const SAVE_SAVED_FOOD_TOOL = "mcp:save_saved_food";

const refused = (reason: string, code: string): ToolOutcome => ({ status: "refused", reason, code });
const ask = (question: string): ToolOutcome => ({ status: "needs_input", question });
const cal = (n: number) => fmtNum(Math.round(n));

/** A saved item's numbers exactly as stored (13.25 g stays 13.25). */
const exactNumbers = (s: Saved) => `${cal(s.calories)} cal, ${s.protein} g protein per ${s.per}`;

const view = (s: Saved) => ({
  saved_id: s.id, name: s.name, aliases: s.aliases, per: s.per, calories: s.calories, protein_g: s.protein,
  ...(s.kind === "meal" ? { price: s.price } : {}),
});

const listSavedFoods: ConnectorTool = {
  name: "list_saved_foods",
  title: "List saved meals and foods",
  description:
    "The owner's saved meals and library foods in TALOS, with each one's calories and protein per portion and its saved_id " +
    "(log_food takes it as saved_id). query narrows the list to names or aliases containing it. An empty list says \"none saved\".",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      query: { type: "string", description: "Part of a name or alias, to narrow the list. Leave out for everything." },
    },
  },

  async run(db, input) {
    if (input.query != null && typeof input.query !== "string") return refused("query must be text.", "bad_input");
    const q = typeof input.query === "string" ? input.query.trim().toLowerCase() : "";
    const saved = await loadSaved(db);
    if (!saved) throw new Error("couldn't read saved meals and foods");
    const hits = q ? saved.filter((s) => [s.name, ...s.aliases].some((n) => n.toLowerCase().includes(q))) : saved;
    const meals = hits.filter((s) => s.kind === "meal");
    const foods = hits.filter((s) => s.kind === "food");
    const line = (xs: Saved[], what: string) =>
      xs.length ? `${what}: ${xs.map((s) => `${s.name} (${exactNumbers(s)})`).join("; ")}.` : `${what}: none saved.`;
    return {
      status: "ok",
      data: {
        ...(q ? { query: input.query } : {}),
        meals: meals.length ? meals.map(view) : "none saved",
        foods: foods.length ? foods.map(view) : "none saved",
        summary: `${line(meals, "Saved meals")} ${line(foods, "Foods")}`,
      },
    };
  },
};

/** A number argument: null when left out, "bad" when it's there but not a usable number. */
function numArg(v: unknown): number | null | "bad" {
  if (v === undefined || v === null) return null;
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : "bad";
}

const saveSavedFood: ConnectorTool = {
  name: "save_saved_food",
  title: "Save a new meal or food",
  description:
    "Adds a new saved meal (kind 'meal': one portion, e.g. 'my usual bowl') or library food (kind 'food': one serving, e.g. 'egg', '100 g rice') to TALOS, " +
    "so log_food can use it by name. Only numbers the owner typed: calories and protein per portion (and serving_amount for a food). " +
    "It first asks a question showing what will be saved: show it to the owner, and call again with confirmed true and the question's confirm_token only after they say yes. " +
    "name, unit and aliases are copied from the owner's words. It doesn't change an item that's already saved; that's done in TALOS. " +
    "The result is saved (with a receipt), needs_input (ask its question and add the answer to source_text), or refused (say why).",
  annotations: { readOnlyHint: false, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["kind", "name", "source_text"],
    properties: {
      kind: { type: "string", enum: ["meal", "food"], description: "meal = a saved meal (a portion of something); food = a single food in the food list." },
      name: { type: "string", description: "Its name, exactly as the owner wrote it." },
      aliases: { type: "array", items: { type: "string" }, description: "Other names the owner gave for it, as written. Leave out if none." },
      unit: { type: "string", description: "What one portion or serving is ('bowl', 'scoop', 'g'), as the owner wrote it. Leave out for 'serving'." },
      serving_amount: { type: "number", exclusiveMinimum: 0, description: "Food only: the size of one serving the owner typed (100 for '100 g'). Leave out for 1." },
      calories: { type: "number", minimum: 0, description: "Calories per portion or serving, as the owner typed it." },
      protein: { type: "number", minimum: 0, description: "Grams of protein per portion or serving, as the owner typed it." },
      confirmed: { type: "boolean", description: "True only after the owner said yes to what will be saved." },
      confirm_token: CONFIRM_TOKEN_PROP,
      source_text: { type: "string", description: "Every message the owner sent about this item, exactly as written, in order, one per line." },
    },
  },

  async run(db, input) {
    const text = typeof input.source_text === "string" ? input.source_text : "";
    if (!text.trim()) return refused("source_text is required: pass the owner's exact words.", "missing_source_text");
    const kind = input.kind;
    if (kind !== "meal" && kind !== "food") return refused("kind must be 'meal' or 'food'.", "bad_input");

    // Words: the owner's own, with their spelling.
    if (typeof input.name !== "string" || !input.name.trim()) return ask(`What should the ${kind} be called?`);
    const name = ownWords(input.name.trim(), text);
    if (!name) return refused(`"${input.name}" isn't in the owner's words, so it can't be the name.`, "not_in_source_text");
    let unit = "serving";
    if (input.unit != null) {
      // A unit is a short word that can also sit inside the name ("Pizza", "per pizza"), so it's
      // checked against the owner's words and kept as passed, the way chat keeps it.
      const u = typeof input.unit === "string" ? input.unit.trim() : "";
      if (!u || !ownWords(u, text)) return refused(`"${String(input.unit)}" isn't in the owner's words, so it can't be the unit.`, "not_in_source_text");
      unit = u;
    }
    if (input.aliases != null && !Array.isArray(input.aliases)) return refused("aliases must be a list of names.", "bad_input");
    const aliases: string[] = [];
    for (const a of (input.aliases as unknown[] | undefined) ?? []) {
      const w = typeof a === "string" ? ownWords(a.trim(), text) : null;
      if (!w) return refused(`"${String(a)}" isn't in the owner's words, so it can't be an alias.`, "not_in_source_text");
      // Stored lower case, as chat stores them.
      const low = w.toLowerCase();
      if (low !== name.toLowerCase() && !aliases.includes(low)) aliases.push(low);
    }

    // Numbers: only ones the owner typed.
    const nums = { calories: numArg(input.calories), protein: numArg(input.protein), serving_amount: numArg(input.serving_amount) };
    const bad = Object.entries(nums).find(([, v]) => v === "bad");
    if (bad) return refused(`${bad[0]} must be a number of 0 or more.`, "bad_input");
    const n = nums as { calories: number | null; protein: number | null; serving_amount: number | null };
    if (kind === "meal" && n.serving_amount != null) return refused("serving_amount is for a food; a meal is one portion.", "bad_input");
    if (n.serving_amount === 0) return refused("serving_amount must be more than 0.", "bad_input");
    for (const [k, v] of Object.entries(n)) {
      if (v != null && !numberTyped(v, text)) return refused(`${v} isn't in the owner's message, so it can't be the ${k.replace("_", " ")}.`, "not_in_source_text");
    }
    const per = n.serving_amount != null ? `${n.serving_amount} ${unit}` : unit;
    if (n.calories == null) return ask(`How many calories are in one ${per} of ${name}?`);
    const calories = Math.round(n.calories);
    // Every number is passed and checked; none is read out of the words by guesswork.
    const protein = n.protein;
    if (protein == null) return ask(`How much protein is in one ${per} of ${name}?`);

    // New only: a name already saved (as a name or an alias) is changed in TALOS, not here.
    const saved = await loadSaved(db);
    if (!saved) throw new Error("couldn't read saved meals and foods");
    const taken = exactMatches(name, saved.filter((s) => s.kind === kind));
    if (taken.length) {
      return refused(`${taken[0].name} is already saved (${exactNumbers(taken[0])}). Nothing was saved; change it in TALOS.`, "already_saved");
    }

    const what = `${kind === "meal" ? "saved meal" : "food"} ${name}: ${cal(calories)} cal, ${protein} g protein per ${per}` +
      (aliases.length ? ` (also called ${aliases.join(", ")})` : "");
    const warn = foodWarnings(calories, protein);
    const gate = confirmGate(input, "save_saved_food", `Save the new ${what}?${warn.length ? ` ${warn.join(" ")}` : ""}`,
      { kind, name, aliases, unit, serving_amount: n.serving_amount ?? 1, calories, protein }, `Save the new ${what}?`);
    if (gate) return gate;

    const out = kind === "meal"
      ? await saveNewMeal(db, { name, aliases, unit, calories, protein_g: protein }, SAVE_SAVED_FOOD_TOOL)
      : await saveNewFood(db, { name, aliases, serving_amount: n.serving_amount ?? 1, serving_unit: unit, calories, protein_g: protein }, SAVE_SAVED_FOOD_TOOL);
    if (out?.status === "conflict") return refused(`A ${kind} named "${name}" is already saved. Nothing was saved.`, "already_saved");
    if (out?.status !== "saved" || !out.row) throw new Error(`${kind === "meal" ? "save_meal" : "save_food"} failed`);
    const row = out.row;
    return {
      status: "saved",
      receipt: {
        summary: `Saved ${what}.`,
        table: kind === "meal" ? "saved_meals" : "foods",
        row_id: String(row.id),
        logical_date: null,
        action_id: out.action_id ?? null,
        saved_id: String(row.id),
        name: String(row.name),
        calories: Number(row.calories),
        protein_g: Number(row.protein_g),
      },
    };
  },
};

export const savedTools: ConnectorTool[] = [listSavedFoods, saveSavedFood];
