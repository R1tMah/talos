// The Claude connector's food tools (spec: tmp/builders/connector-spec.md, 5.2 and 5.3).
//
// log_food writes through the same database functions TALOS chat uses (log_saved_meal,
// log_food_item, log_food, log_spending, all through lib/agent/tools.ts), plus
// log_food_estimate for a confirmed photo estimate. Each logs an actions row, whose id
// is the receipt's action_id, so Undo works the same whichever side logged the entry.
// today_totals reads a day's totals from the daily_totals view. Code decides every
// outcome; the model only relays it.

import { fmtDay, fmtNum, logicalDateIn } from "@/lib/date";
import { bareProteinG } from "@/lib/agent/tools/food/bareProteinG";
import { exactMatches } from "@/lib/agent/tools/food/exactMatches";
import { saveFoodItem } from "@/lib/agent/tools/food/saveFoodItem";
import { saveSavedMeal } from "@/lib/agent/tools/food/saveSavedMeal";
import { saveSpending } from "@/lib/agent/tools/spending/saveSpending";
import { saveTypedFood } from "@/lib/agent/tools/food/saveTypedFood";
import { rpc } from "@/lib/agent/tools/rpc";
import { typed } from "@/lib/agent/tools/typed";
import type { RpcOut } from "@/lib/agent/tools/RpcOut";
import { loadOwnerList } from "@/lib/loadOwnerList";
import { DEFAULT_SPEND_CATEGORIES } from "@/lib/spending";
import { foodEstimateError, foodWarnings, LIMITS, portionWarnings } from "@/lib/validate";
import { moneyTyped } from "@/lib/moneyTyped";
export { moneyTyped };
import { CONFIRM_TOKEN_PROP, confirmGate, dateConflict, isOutcome, logDay, pastDayLead } from "./args";
import type { ConnectorDb, ConnectorTool, Receipt, ToolOutcome } from "./types";

/** What the actions log records as the writer, so connector writes can be told apart from chat's. */
export const LOG_FOOD_TOOL = "mcp:log_food";

// ---- Small helpers -----------------------------------------------------------------------

const refused = (reason: string, code: string): ToolOutcome => ({ status: "refused", reason, code });
const ask = (question: string, options?: string[]): ToolOutcome => (options ? { status: "needs_input", question, options } : { status: "needs_input", question });

/** One decimal at most: 40 -> "40", 40.25 -> "40.3". */
const g = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const cal = (n: number) => fmtNum(Math.round(n));
const money = (n: number) => `$${n.toFixed(2)}`;

// Kept re-exported above from lib/moneyTyped for connector callers.

/** A number argument: null when left out, "bad" when it's there but not a usable number. */
function numArg(v: unknown): number | null | "bad" {
  if (v === undefined || v === null) return null;
  return typeof v === "number" && Number.isFinite(v) ? v : "bad";
}

function strArg(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** Today's logical day (4am rule) in the owner's timezone from settings, or null when it can't be read. */
export async function ownerToday(db: ConnectorDb, now: Date): Promise<string | null> {
  const { data, error } = await db.from("settings").select("timezone").eq("id", 1).single();
  if (error || !data) return null;
  return logicalDateIn(data.timezone, now);
}

// ---- The owner's saved meals and foods ---------------------------------------------------

export interface Saved {
  kind: "meal" | "food";
  id: string;
  name: string;
  aliases: string[];
  /** One portion: "bowl", or for a library food its serving ("100 g"). */
  per: string;
  unit: string;
  calories: number;
  protein: number;
  price: number | null;
}

const KIND_LABEL = { meal: "saved meal", food: "food" } as const;
/** How an option names a saved item: its name, kind and id. Its id, passed back as saved_id, picks exactly that one. */
export const optionOf = (s: Saved) => `${s.name} (${KIND_LABEL[s.kind]}) [saved_id ${s.id}]`;
export const numbersOf = (s: Saved) => `${cal(s.calories)} cal, ${g(s.protein)} g protein per ${s.per}`;

export async function loadSaved(db: ConnectorDb): Promise<Saved[] | null> {
  const [meals, foods] = await Promise.all([
    db.from("saved_meals").select("id, name, aliases, portion_unit, calories, protein_g, price").is("deleted_at", null).order("name"),
    db.from("foods").select("id, name, aliases, serving_amount, serving_unit, calories, protein_g").is("deleted_at", null).order("name"),
  ]);
  if (meals.error || foods.error || !meals.data || !foods.data) return null;
  return [
    ...meals.data.map((m): Saved => ({
      kind: "meal", id: m.id, name: m.name, aliases: m.aliases ?? [], per: m.portion_unit, unit: m.portion_unit,
      calories: Number(m.calories), protein: Number(m.protein_g), price: m.price == null ? null : Number(m.price),
    })),
    ...foods.data.map((f): Saved => ({
      kind: "food", id: f.id, name: f.name, aliases: f.aliases ?? [],
      // The serving exactly as stored ("1.25 cups"), never rounded.
      per: Number(f.serving_amount) === 1 ? f.serving_unit : `${Number(f.serving_amount)} ${f.serving_unit}`,
      unit: f.serving_unit, calories: Number(f.calories), protein: Number(f.protein_g), price: null,
    })),
  ];
}

/**
 * Saved items for `q`. One rule: an option this tool gave ("Oats (food)") is that kind's
 * item with that name (names are unique per kind), so picking one always settles it.
 * Anything else matches by exact name or alias, ignoring case, as chat matches them.
 */
function matchSaved(q: string, saved: Saved[]): Saved[] {
  const m = q.match(/^(.*)\s\((saved meal|food)\)$/i);
  if (m) {
    const kind = m[2].toLowerCase() === "food" ? "food" : "meal";
    const picked = exactMatches(m[1], saved.filter((s) => s.kind === kind).map((s) => ({ ...s, aliases: [] })));
    if (picked.length === 1) return [saved.find((s) => s.kind === picked[0].kind && s.id === picked[0].id)!];
  }
  return exactMatches(q, saved);
}

// ---- log_food ----------------------------------------------------------------------------

type Row = Record<string, unknown>;

/** The receipt for a saved food_log row, plus the price logged with it, if any. */
async function finish(
  db: ConnectorDb,
  out: RpcOut,
  o: { label: string; source: string; price: number | null; ignored?: string },
): Promise<ToolOutcome> {
  const row = out.row as Row;
  const date = String(row.logical_date);
  const calories = Number(row.calories), protein = Number(row.protein_g);
  const receipt: Receipt = {
    summary: "",
    table: "food_log",
    row_id: String(row.id),
    logical_date: date,
    action_id: out.action_id ?? null,
    description: String(row.description),
    calories,
    protein_g: protein,
    source: o.source,
    is_estimate: row.is_estimate === true,
    spending: null,
  };
  let summary = `Logged ${o.label}: ${cal(calories)} cal, ${g(protein)} g protein, ${fmtDay(date)}.`;
  if (receipt.is_estimate) {
    receipt.range = {
      calories_low: Number(row.calories_low), calories_high: Number(row.calories_high),
      protein_low: Number(row.protein_low), protein_high: Number(row.protein_high),
    };
    summary = `Logged ${o.label} as an estimate: ${cal(calories)} cal (${cal(Number(row.calories_low))}–${cal(Number(row.calories_high))}), ` +
      `${g(protein)} g protein (${g(Number(row.protein_low))}–${g(Number(row.protein_high))}), ${fmtDay(date)}.`;
  }

  // A priced saved meal logged its own spending (log_saved_meal, linked to the entry).
  let spent: Row | null = out.spending ?? null;
  let spentAction = out.spending_action_id ?? null;
  // A price the owner typed: logged here, linked to the entry, so undoing the food undoes it too.
  if (o.price != null) {
    // Food & drink by key, so it follows a rename (Other once it's removed).
    const category = await db.rpc("spend_category_for", { p_key: "food" });
    const s = category.error ? null : await saveSpending(
      db, { date, amount: o.price, what: String(row.description), category: category.data, foodLogId: String(row.id) }, LOG_FOOD_TOOL,
    );
    if (s?.status === "saved" && s.row) {
      spent = s.row;
      spentAction = s.action_id ?? null;
    } else {
      receipt.spending_failed = true;
      summary += ` The ${money(o.price)} price was not saved.`;
    }
  }
  if (spent) {
    receipt.spending = { row_id: String(spent.id), amount: Number(spent.amount), action_id: spentAction };
    summary += ` Spent ${money(Number(spent.amount))} (${String(spent.category)}).`;
  }
  if (o.ignored) {
    receipt.ignored = o.ignored;
    summary += ` Used the saved numbers, not ${o.ignored}.`;
  }
  receipt.summary = summary;
  return { status: "saved", receipt };
}

const dbFailed = () => refused("The database didn't save it. Nothing was logged.", "db_error");

async function logSaved(
  db: ConnectorDb, s: Saved, a: { date: string; servings: number; price: number | null; ignored?: string },
): Promise<ToolOutcome> {
  // A priced meal logs its own price, unless the owner typed one: then that one is logged instead.
  const out = s.kind === "meal"
    ? await saveSavedMeal(db, { date: a.date, mealId: s.id, portions: a.servings, minus: [], spend: a.price == null }, LOG_FOOD_TOOL)
    : await saveFoodItem(db, { date: a.date, foodId: s.id, servings: a.servings }, LOG_FOOD_TOOL);
  if (out?.status === "not_found") return refused(`${s.name} is no longer saved. Nothing was logged.`, "not_found");
  if (out?.status !== "saved" || !out.row) return dbFailed();
  // "Oats, 1 × 40 g", "Chipotle Bowl, 2 × bowl": servings of the saved portion.
  const label = `${s.name}, ${g(a.servings)} × ${s.per}`;
  return finish(db, out, { label, source: s.kind === "meal" ? "saved_meal" : "saved_food", price: a.price, ignored: a.ignored });
}

const logFood: ConnectorTool = {
  name: "log_food",
  title: "Log food",
  description:
    "Logs something the owner ate to TALOS, for today's logical day (days start at 4am), or for a day the owner named: date, YYYY-MM-DD, " +
    "today or up to 7 days back (older days are logged in the TALOS Nutrition tab). Today and yesterday log straight away; 2 to 7 days back asks first, naming the day. " +
    "A price goes on the same day as the food. Three ways, and code picks in this order:\n" +
    "1. Saved: saved_name is one of the owner's saved meals or foods (exact name or alias). Its saved numbers are used; " +
    "any numbers passed are ignored. servings is how many the owner said, read from their words ('two' = 2, 'half' = 0.5); " +
    "leave it out (1) when they didn't say.\n" +
    "2. Stated: name plus calories (and protein if given), only numbers the owner typed. Every number must appear in source_text.\n" +
    "3. Estimate (a photo, or a restaurant meal with no numbers): name plus calories_low, calories_high, protein_low, protein_high. " +
    "It asks a question showing the ranges: show it to the owner, say it is an estimate, and call again with confirmed true and the question's confirm_token only after they say yes.\n" +
    "price is optional: only a price the owner typed with a $ ('$14.50'); it is logged as Food & drink spending linked to the entry. " +
    "source_text is every message the owner sent about this food, exactly as written, in order, one per line, so every number " +
    "they gave appears in it. The result is saved (with a receipt), needs_input (ask the owner its question; when it lists options, " +
    "they are saved items: call again with saved_id set to the id in the chosen option (the part after 'saved_id'); when it asks for something (a number, a name), " +
    "call again with their answer added to source_text; when it asks whether to log something (as it is, or an estimate), call again with confirmed " +
    "true and the question's confirm_token only if they say yes, and log nothing if they say no), or refused (say why). " +
    "For each requested food, say it was logged only if this tool returned status saved with a receipt for that food. " +
    "Report the food, calories, protein, and estimate status from the receipt. Include only saved foods in the total you report for this request. " +
    "If the receipt says spending_failed, report the food as saved and the linked spending as failed.",
  annotations: { readOnlyHint: false, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["source_text"],
    properties: {
      source_text: {
        type: "string",
        description: "Every message the owner sent about this food, exactly as written, in order, one per line.",
      },
      saved_name: { type: "string", description: "A saved meal or food name or alias, as the owner wrote it." },
      saved_id: { type: "string", description: "The saved_id from an option this tool returned, once the owner picks it. Picks exactly that saved item." },
      servings: {
        type: "number", exclusiveMinimum: 0,
        description: "How many servings or portions of the saved item the owner said ('two' = 2, 'half' = 0.5). Leave out if they didn't say.",
      },
      name: { type: "string", description: "Short name of the food, in the owner's words (stated or estimate)." },
      calories: { type: "number", minimum: 0, description: "Calories the owner typed." },
      protein: { type: "number", minimum: 0, description: "Grams of protein the owner typed." },
      price: { type: "number", exclusiveMinimum: 0, description: "Dollars the owner typed for it, e.g. 14.5 for '$14.50'." },
      date: { type: "string", description: "YYYY-MM-DD by the 4am logical day, only when the owner named a day ('yesterday', 'on Monday'): today or up to 7 days back. Leave out for today." },
      calories_low: { type: "number", minimum: 0, description: "Estimate: low end of the calorie range." },
      calories_high: { type: "number", minimum: 0, description: "Estimate: high end of the calorie range." },
      protein_low: { type: "number", minimum: 0, description: "Estimate: low end of the protein range, in grams." },
      protein_high: { type: "number", minimum: 0, description: "Estimate: high end of the protein range, in grams." },
      confirmed: {
        type: "boolean",
        description: "True only after the owner said yes to a question this tool asked (the estimate ranges, or logging something as it is).",
      },
      confirm_token: CONFIRM_TOKEN_PROP,
    },
  },

  async run(db, input, ctx) {
    const text = typeof input.source_text === "string" ? input.source_text : "";
    if (!text.trim()) return refused("source_text is required: pass the owner's exact words.", "missing_source_text");
    const savedName = strArg(input.saved_name);
    const savedId = strArg(input.saved_id);
    const name = strArg(input.name);

    const nums = {
      servings: numArg(input.servings), calories: numArg(input.calories), protein: numArg(input.protein), price: numArg(input.price),
      calories_low: numArg(input.calories_low), calories_high: numArg(input.calories_high),
      protein_low: numArg(input.protein_low), protein_high: numArg(input.protein_high),
    };
    const bad = Object.entries(nums).find(([, v]) => v === "bad" || (typeof v === "number" && v < 0));
    if (bad) return refused(`${bad[0]} must be a number of 0 or more.`, "bad_input");
    const n = nums as { [K in keyof typeof nums]: number | null };

    // A price is only ever one the owner typed.
    if (n.price != null) {
      if (n.price <= 0) return refused("price must be more than 0.", "bad_input");
      if (!moneyTyped(n.price, text)) {
        return refused(`The owner didn't write $${n.price}, so it can't be logged as the price. A price is written with a $.`, "not_in_source_text");
      }
    }
    const price = n.price == null ? null : Math.round(n.price * 100) / 100;
    if (n.servings != null && n.servings <= 0) return refused("servings must be more than 0.", "bad_input");
    const servings = n.servings ?? 1;

    const query = savedName ?? name;
    if (!query && !savedId) return ask("What did you eat?");

    const [today, saved] = await Promise.all([ownerToday(db, ctx.now), loadSaved(db)]);
    if (!today || !saved) return refused("Couldn't read TALOS settings or saved foods. Nothing was logged.", "db_error");
    const date = logDay(input.date, today, "Nutrition");
    if (isOutcome(date)) return date;
    const conflict = dateConflict(date, text);
    if (conflict) return conflict;
    // 2 to 7 days back: every path asks, its question led by the day (the token covers the date).
    const lead = pastDayLead(date, today);
    const asking = (...why: (string | null | undefined)[]) => {
      const parts = [lead, ...why].filter((x): x is string => !!x);
      return parts.length ? parts.join(" ") : null;
    };

    const stated = n.calories != null;
    const estimate = [n.calories_low, n.calories_high, n.protein_low, n.protein_high].some((v) => v != null);

    // 1. Saved wins: over stated numbers, and over an estimate.
    // An option's saved_id picks exactly that item, whatever its name looks like.
    let matches: Saved[] = [];
    if (savedId) {
      const byId = saved.find((x) => x.id === savedId);
      if (!byId) return refused("No saved meal or food has that saved_id. Nothing was logged.", "not_found");
      matches = [byId];
    }
    if (!matches.length && savedName) matches = matchSaved(savedName, saved);
    if (!matches.length && name) matches = matchSaved(name, saved);
    if (matches.length > 1) {
      return ask(
        `"${query}" matches ${matches.length} saved items: ${matches.map((s) => `${optionOf(s)}, ${numbersOf(s)}`).join("; ")}. Which one?`,
        matches.map(optionOf),
      );
    }
    if (matches.length === 1) {
      const s = matches[0];
      // An estimate for something that's saved: offer the saved numbers instead.
      if (!savedName && !savedId && estimate && !stated) {
        return ask(`${s.name} is saved: ${numbersOf(s)}. Log the saved ${s.name} instead of an estimate?`, [optionOf(s)]);
      }
      const portion = portionWarnings(servings);
      // What the log will be: the totals, and the spending it adds (the typed price, else a saved meal's price × portions).
      const spend = price ?? (s.kind === "meal" && s.price != null ? Math.round(s.price * servings * 100) / 100 : null);
      const plain = `Log ${g(servings)} of ${s.name} (${cal(s.calories * servings)} cal, ${g(s.protein * servings)} g protein` +
        `${spend != null ? `, ${money(spend)} spending` : ""}), ${fmtDay(date)}?`;
      const why = asking(portion[0]);
      const gate = confirmGate(input, "log_food", why ? `${why} ${plain}` : null, { date, saved: s, servings, price }, plain);
      if (gate) return gate;
      const given = [
        n.calories != null ? `${cal(n.calories)} cal` : null,
        n.protein != null ? `${g(n.protein)} g protein` : null,
        estimate ? "the estimate" : null,
      ].filter(Boolean);
      return logSaved(db, s, { date, servings, price, ignored: given.length ? given.join(" and ") : undefined });
    }

    // 2. Stated: every number must be one the owner typed.
    if (stated) {
      const what = name ?? savedName!;
      if (!typed(n.calories, text)) {
        return refused(`${n.calories} isn't in the owner's message, so it can't be logged as stated calories.`, "not_in_source_text");
      }
      if (n.protein != null && !typed(n.protein, text)) {
        return refused(`${n.protein} isn't in the owner's message, so it can't be logged as stated protein.`, "not_in_source_text");
      }
      const calories = Math.round(n.calories!);
      const protein = n.protein ?? bareProteinG(text, [n.calories]);
      if (protein == null) return ask(`How much protein was in ${what}?`);
      const warnings = foodWarnings(calories, protein);
      const plain = `Log ${what} as typed: ${cal(calories)} cal, ${g(protein)} g protein${price != null ? `, ${money(price)} spending` : ""}, ${fmtDay(date)}?`;
      const why = asking(...warnings);
      const gate = confirmGate(input, "log_food", why ? `${why} ${plain}` : null, { date, what, calories, protein, price }, plain);
      if (gate) return gate;
      const out = await saveTypedFood(db, { date, description: what, calories, protein_g: protein }, LOG_FOOD_TOOL);
      if (out?.status !== "saved" || !out.row) return dbFailed();
      return finish(db, out, { label: what, source: "stated", price });
    }

    // 3. Estimate: only a full range, and only once the owner has said yes to it.
    if (estimate) {
      const what = name ?? savedName!;
      const [cl, ch, pl, ph] = [n.calories_low, n.calories_high, n.protein_low, n.protein_high];
      if (cl == null || ch == null || pl == null || ph == null) {
        return refused("An estimate needs calories_low, calories_high, protein_low and protein_high.", "incomplete_estimate");
      }
      if (cl > ch || pl > ph || ch > LIMITS.foodEstimateMaxCalories || ph > LIMITS.foodEstimateMaxProtein) {
        const msg = foodEstimateError({ calories_low: cl, calories_high: ch, protein_low: pl, protein_high: ph });
        return refused(msg ?? "Each range's low end must be at or below its high end.", "bad_range");
      }
      const plain = `Log ${what} as an estimate: ${cal(cl)}–${cal(ch)} cal, ${g(pl)}–${g(ph)} g protein${price != null ? `, ${money(price)} spending` : ""}, ${fmtDay(date)}?`;
      const gate = confirmGate(input, "log_food", lead ? `${lead} ${plain}` : plain, { date, what, range: [cl, ch, pl, ph], price }, plain);
      if (gate) return gate;
      const out = await rpc(db, "log_food_estimate", {
        p_date: date, p_description: what, p_calories_low: cl, p_calories_high: ch, p_protein_low: pl, p_protein_high: ph, p_tool: LOG_FOOD_TOOL,
      });
      if (out?.status !== "saved" || !out.row) return dbFailed();
      return finish(db, out, { label: what, source: "estimate", price });
    }

    const wanted = n.protein != null ? "How many calories" : "How many calories and how much protein";
    if (savedName && !name) return ask(`Nothing saved is named "${savedName}". ${wanted} was it?`);
    return ask(`${wanted} was ${query}?`);
  },
};

// ---- today_totals ------------------------------------------------------------------------

/** "YYYY-MM-DD" naming a day on the calendar (not 2026-02-30 or 2026-13-01). */
export function realDate(s: string) {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const [y, mo, d] = m.slice(1).map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

const todayTotals: ConnectorTool = {
  name: "today_totals",
  title: "Day's food totals",
  description:
    "A day's food totals from TALOS: calories and protein summed by the database, how many entries and how many are estimates, " +
    "the owner's saved targets for that day, their latest weight, and the day's Food & drink spending. Defaults to today's logical day " +
    "(days start at 4am). A day with no food entries says \"no entries\". Report the numbers as returned; no advice or judgments.",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      date: { type: "string", description: "YYYY-MM-DD. Leave out for today." },
    },
  },

  async run(db, input, ctx) {
    let date: string | null;
    if (input.date !== undefined && input.date !== null) {
      if (typeof input.date !== "string" || !realDate(input.date)) return refused("date must be a real date as YYYY-MM-DD.", "bad_input");
      date = input.date;
    } else {
      date = await ownerToday(db, ctx.now);
      if (!date) return refused("Couldn't read the owner's timezone from TALOS settings.", "db_error");
    }

    const [day, estimates, targets, weight, spending, categories] = await Promise.all([
      db.from("daily_totals").select("calories, protein_g, entries").eq("logical_date", date).maybeSingle(),
      db.from("food_log").select("id", { count: "exact", head: true }).eq("logical_date", date).eq("is_estimate", true).is("deleted_at", null),
      db.rpc("targets_for", { p_date: date }),
      db.from("weights").select("weight_lb, logical_date").is("deleted_at", null).lte("logical_date", date).order("logical_date", { ascending: false }).limit(1),
      // Food prices only: what chat and this connector log for food is the Food & drink category (found by key).
      db.from("spending").select("amount, category").eq("logical_date", date).is("deleted_at", null),
      loadOwnerList(db, "spend"),
    ]);
    if (day.error || estimates.error || targets.error || weight.error || spending.error || !categories) {
      return refused("Couldn't read the day's totals from TALOS.", "db_error");
    }

    const data: Record<string, unknown> = { date };
    const parts: string[] = [];
    const entries = Number(day.data?.entries ?? 0);
    if (day.data && entries > 0) {
      const calories = Number(day.data.calories), protein = Number(day.data.protein_g);
      const est = estimates.count ?? 0;
      data.totals = { calories, protein_g: protein, entries, ...(est ? { estimates: est } : {}) };
      parts.push(
        `${fmtDay(date)}: ${cal(calories)} cal and ${g(protein)} g protein from ${entries} ${entries === 1 ? "entry" : "entries"}` +
          (est ? ` (includes ${est} ${est === 1 ? "estimate" : "estimates"}).` : "."),
      );
    } else {
      data.totals = "no entries";
      parts.push(`${fmtDay(date)}: no food entries.`);
    }

    const t = (Array.isArray(targets.data) ? targets.data[0] : targets.data) as { calorie_target?: unknown; protein_target_g?: unknown } | null;
    if (t && t.calorie_target != null && t.protein_target_g != null) {
      data.targets = { calories: Number(t.calorie_target), protein_g: Number(t.protein_target_g) };
      parts.push(`Saved targets: ${cal(Number(t.calorie_target))} cal, ${g(Number(t.protein_target_g))} g protein.`);
    }

    const w = weight.data?.[0];
    if (w) {
      data.latest_weight = { lb: Number(w.weight_lb), date: w.logical_date };
      parts.push(`Latest weight: ${Number(w.weight_lb).toFixed(1)} lb (${fmtDay(w.logical_date)}).`);
    }

    const food = categories.find((c) => c.key === "food")?.name ?? DEFAULT_SPEND_CATEGORIES.food;
    const spent = (spending.data ?? []).filter((s) => s.category === food);
    if (spent.length) {
      const total = Math.round(spent.reduce((sum, s) => sum + Number(s.amount), 0) * 100) / 100;
      data.spending = { total, entries: spent.length };
      parts.push(`${food} spending: ${money(total)} across ${spent.length} ${spent.length === 1 ? "entry" : "entries"}.`);
    }

    data.summary = parts.join(" ");
    return { status: "ok", data };
  },
};

export const foodTools: ConnectorTool[] = [logFood, todayTotals];
