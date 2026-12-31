import { fmtDay } from "@/lib/date";
import { portionWarnings } from "@/lib/validate";
import { closest, nameScore } from "../../fuzzy";
import { mealSpend } from "@/lib/savedSpendLinks";
import type { Commit } from "../Commit";
import type { Resolved } from "../Resolved";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { dateFor } from "../dateFor";
import { daysAgo } from "../daysAgo";
import { g } from "../g";
import { norm } from "../norm";
import { num } from "../num";
import { rpc } from "../rpc";
import { money } from "../spending/money";
import { spendView } from "../spending/spendView";
import { verbatim } from "../verbatim";
import type { LibFood } from "./LibFood";
import type { SavedMeal } from "./SavedMeal";
import { countName } from "./countName";
import { exactMatches } from "./exactMatches";
import { foodView } from "./foodView";
import { itemLabel } from "./itemLabel";
import { itemMacros } from "./itemMacros";
import { itemSchema } from "./itemSchema";
import { listOf } from "./listOf";
import { pickFood } from "./pickFood";
import { saveFoodItem } from "./saveFoodItem";
import { saveSavedMeal } from "./saveSavedMeal";
import { servingsOf } from "./servingsOf";

/** The owner typed an amount ("$14", "spent", "paid"): chat's log_spending covers the money. */
const TYPED_SPEND = /\b(?:spent|spend|paid|bought)\b|\$\s?\d/i;

export const logSavedMeal: ToolDef = {
  name: "log_saved_meal",
  display: "Saved meal",
  definition: {
    name: "log_saved_meal",
    description:
      "One of the owner's saved meals, named in the message (see the saved meals list). Use only when the owner names " +
      "a saved meal or one of its aliases; a generic word like 'breakfast' or 'lunch' alone is not a saved meal. " +
      "Changes to it go here too: ingredients left out ('without guac', 'one less chicken') in without, and foods from " +
      "the food list eaten with it ('with a side tortilla') in extra. Not for foods that aren't in either list.",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["meal", "portions", "without", "extra", "days_ago", "confidence"],
      properties: {
        meal: { type: "string", description: "The saved meal name or alias as the owner wrote it." },
        portions: { type: ["number", "null"], description: "How many portions the owner said (e.g. '6 oz' of a per-oz meal is 6, 'half' is 0.5). Null if not said." },
        without: {
          type: "array",
          items: itemSchema("How many servings of it to leave out ('one less chicken' = 1). Null = all of it."),
          description: "Ingredients of this meal the owner left out. Empty if none.",
        },
        extra: {
          type: "array",
          items: itemSchema("How many. Null = 1."),
          description: "Foods from the food list eaten along with this meal. Empty if none.",
        },
        days_ago: daysAgo,
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const q = norm(String(input.meal ?? ""));
    if (!q) return { status: "invalid", detail: "No saved meal named." };
    const portions = typeof input.portions === "number" && input.portions > 0 ? input.portions : 1;
    const date = dateFor(input, ctx.today);
    const byId = new Map(ctx.foods.map((f) => [f.id, f]));

    // Extras come from the whole food list.
    const extras: { food: LibFood; servings: number }[] = [];
    for (const e of listOf(input.extra)) {
      const f = pickFood(String(e.food ?? ""), ctx.foods, "your food list");
      if (typeof f === "string") return { status: "invalid", detail: f };
      extras.push({ food: f, servings: servingsOf(e.servings, 1) });
    }

    // "Without" only ever matches the chosen meal's own ingredients.
    const minusFor = (m: SavedMeal): { food: LibFood; servings: number; has: number }[] | string => {
      const without = listOf(input.without);
      if (!without.length) return [];
      const ingredients = m.items.map((i) => byId.get(i.foodId)).filter((f): f is LibFood => !!f);
      if (!ingredients.length) return `${m.name} has no ingredients tagged, so nothing can be left out.`;
      const out: { food: LibFood; servings: number; has: number }[] = [];
      for (const w of without) {
        const f = pickFood(String(w.food ?? ""), ingredients, m.name);
        if (typeof f === "string") return f;
        const has = m.items.find((i) => i.foodId === f.id)!.servings;
        const s = servingsOf(w.servings, has);
        if (s > has) return `${m.name} only has ${g(has)} of ${f.name}.`;
        out.push({ food: f, servings: s, has });
      }
      return out;
    };

    // A priced meal logs its spending too, unless the owner typed an amount: then
    // log_spending records what they typed and this would count it twice.
    const typedMoney = TYPED_SPEND.test(ctx.text);

    // A meal linked to a saved spending logs that instead of its price; one with no saved
    // amount asks for it (an exact match) or is offered without the spending (a guess).
    const toOption = (m: SavedMeal, alias: string | null = null) => {
      const minus = minusFor(m);
      if (typeof minus === "string") return minus;
      const ms = typedMoney ? null : mealSpend(m, portions);
      const spend = ms != null;
      const fields: [string, string][] = [["Meal", m.name], ["Portions", `${portions} ${m.unit}`], ["Date", fmtDay(date)]];
      if (ms?.kind === "price") fields.push(["Spending", money(ms.amount)]);
      if (ms?.kind === "linked") fields.push(["Spending", `${money(ms.amount)}, ${ms.name}`]);
      if (minus.length) fields.push(["Without", minus.map((x) => (x.servings === x.has ? x.food.name : `${g(x.servings)} of ${g(x.has)} ${x.food.name}`)).join(", ")]);
      if (extras.length) fields.push(["Plus", extras.map((x) => countName(x.servings, x.food.name)).join(", ")]);
      if (alias) fields.push(["Adds alias", alias]);
      return {
        resolved: {
          date, meal_id: m.id, portions, alias, spend, needs_amount: ms?.kind === "ask", spend_for: m.spend?.id ?? null,
          minus: minus.map((x) => ({ food_id: x.food.id, servings: x.servings })),
          extras: extras.map((x) => ({ food_id: x.food.id, servings: x.servings })),
        } as Resolved,
        fields,
        ask: ms?.kind === "ask" ? ms.name : null,
      };
    };
    type Opt = Exclude<ReturnType<typeof toOption>, string>;
    // Picking one whose linked saved spending has no amount asks for it before anything is written (commit).
    const usable = (list: ReturnType<typeof toOption>[]) =>
      list.filter((o): o is Opt => typeof o !== "string").map(({ resolved, fields, ask }) =>
        ({ resolved, fields: ask ? [...fields, ["Spending", `${ask}, amount asked next`] as [string, string]] : fields }));

    const names = (m: SavedMeal) => [m.name, ...m.aliases].map(norm);
    const exact = exactMatches(q, ctx.meals);
    if (exact.length === 1) {
      const o = toOption(exact[0]);
      if (typeof o === "string") return { status: "invalid", detail: o };
      // Linked to a saved spending with no amount: ask for it, as log_saved_spend does.
      if (o.ask) {
        return { status: "missing", resolved: o.resolved, title: `${exact[0].name}: ${o.ask}`, missing: [{ name: "spend_amount", label: `${o.ask} amount ($ per portion)` }] };
      }
      return { status: "ready", resolved: o.resolved, fields: o.fields, warnings: [...portionWarnings(portions), ...extras.flatMap((x) => portionWarnings(x.servings))] };
    }
    if (exact.length > 1) {
      const all = exact.slice(0, 3).map((m) => toOption(m));
      const options = usable(all);
      return options.length ? { status: "ambiguous", title: "Did you mean…", options } : { status: "invalid", detail: String(all[0]) };
    }

    // Not an exact name: suggest the closest meals ("did you mean"), never log on a guess.
    // Picking one also saves what the owner typed as an alias, so next time it's exact.
    const said = verbatim(input.meal, ctx.text)?.trim().toLowerCase() ?? null;
    const partial = ctx.meals.filter((m) => names(m).some((n) => n.length >= 3 && (n.includes(q) || q.includes(n))));
    const fuzzy = closest(q, ctx.meals, (m) => [m.name, ...m.aliases]).map((x) => x.item);
    const score = (m: SavedMeal) => Math.max(...[m.name, ...m.aliases].map((n) => nameScore(q, n)));
    const suggestions = [...new Map([...partial, ...fuzzy].map((m) => [m.id, m])).values()]
      .sort((a, b) => score(b) - score(a))
      .slice(0, 3);
    if (!suggestions.length) return { status: "invalid", detail: `No saved meal like "${input.meal}".` };
    const all = suggestions.map((m) => toOption(m, said));
    const options = usable(all);
    return options.length ? { status: "ambiguous", title: "Did you mean…", options } : { status: "invalid", detail: String(all[0]) };
  },
  fill(r, values) {
    const v = Math.round(Number(values.spend_amount) * 100) / 100;
    if (!Number.isFinite(v) || v <= 0) return "Amount must be more than 0.";
    return { ...r, spend_amount: v };
  },
  async commit(r, db) {
    // Picked from "did you mean": its linked saved spending has no amount, so ask first.
    if (r.needs_amount === true && r.spend !== false && typeof r.spend_amount !== "number") {
      return { status: "missing", tool: "log_saved_meal", resolved: r, title: "How much was it?", missing: [{ name: "spend_amount", label: "Amount ($ per portion)" }] };
    }
    const out = await saveSavedMeal(
      db,
      {
        date: r.date, mealId: r.meal_id, portions: r.portions, minus: r.minus ?? [], spend: r.spend !== false,
        spendEach: typeof r.spend_amount === "number" ? r.spend_amount : null, requireAmount: r.spend !== false,
        spendFor: typeof r.spend_for === "string" ? r.spend_for : null,
      },
      "log_saved_meal",
    );
    // Its linked saved spending lost its amount since the message was read: ask, then log both.
    if (out?.status === "missing_amount") {
      const saved = (out as { saved?: { id?: string } }).saved;
      return {
        status: "missing", tool: "log_saved_meal", resolved: { ...r, spend_for: saved?.id ?? null }, title: "How much was it?",
        missing: [{ name: "spend_amount", label: "Amount ($ per portion)" }],
      };
    }
    if (out?.status === "link_changed") return { status: "failed", detail: "That meal's saved spending changed since, so nothing was logged. Say it again." };
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const row = out.row;
    const saved: Commit = {
      status: "saved",
      label: `${row.description} × ${g(row.amount)} ${row.unit}: ${row.calories} cal, ${g(row.protein_g)} g protein`,
      actionId: out.action_id ?? null,
      also: [],
      view: foodView(row, r.date, itemMacros(row)),
    };
    // The spending it logged. A linked saved spending is part of the same card: the meal's Undo
    // takes both back. A priced meal's spending keeps its own card and Undo, as before.
    const spent = out.spending;
    const spentText = spent ? `spent $${num(spent.amount).toFixed(2)}, ${String(spent.what)} (${String(spent.category)})` : "";
    if (spent && out.spend_source === "link") {
      saved.label += `; ${spentText}`;
      saved.view = { ...saved.view!, detail: `${saved.view!.detail} · $${num(spent.amount).toFixed(2)} spent` };
    } else if (spent) saved.also!.push({ label: spentText.charAt(0).toUpperCase() + spentText.slice(1), actionId: out.spending_action_id ?? null, view: spendView(spent) });
    else if (out.spend_missing) saved.also!.push({ label: `No spending logged: ${String(out.spend_missing.name)} has no saved amount.`, actionId: null, notSaved: true });
    // Foods eaten with it: each its own entry, with its own Undo.
    for (const x of (r.extras ?? []) as { food_id: string; servings: number }[]) {
      const e = await saveFoodItem(db, { date: r.date, foodId: x.food_id, servings: x.servings }, "log_saved_meal");
      if (e?.status === "saved" && e.row) saved.also!.push({ label: itemLabel(e.row), actionId: e.action_id ?? null, view: foodView(e.row, r.date, itemMacros(e.row)) });
      else saved.also!.push({ label: "Failed: one of the extra foods wasn't logged.", actionId: null, notSaved: true });
    }
    // Picked from "did you mean": remember the owner's wording as an alias.
    if (typeof r.alias === "string" && r.alias) {
      const { data: meal } = await db.from("saved_meals").select("*").eq("id", String(r.meal_id)).is("deleted_at", null).single();
      if (meal && ![meal.name, ...meal.aliases].map(norm).includes(norm(r.alias))) {
        const added = await rpc(db, "update_meal", {
          p_id: meal.id, p_name: meal.name, p_aliases: [...meal.aliases, r.alias], p_portion_unit: meal.portion_unit,
          p_calories: meal.calories, p_protein_g: meal.protein_g, p_carbs_g: meal.carbs_g, p_fat_g: meal.fat_g, p_tool: "log_saved_meal",
        });
        if (added?.status === "saved") saved.also!.push({ label: `Alias "${r.alias}" for ${meal.name}`, actionId: added.action_id ?? null });
      }
    }
    return saved;
  },
};
