// The tool registry: one entry per tool, defining what the model sees, the checks
// code runs on what it proposes, and how a checked proposal is committed.
//
// The model only picks a tool and copies what the owner wrote. Everything here is
// code: name resolution against the database, range checks, verbatim guards, the
// write (through the same database functions the tabs use), and the card text.

import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import type { Feature } from "@/lib/features/Feature";
import { addDays, daysBetween, fmtDay } from "@/lib/date";
import type { Change } from "@/lib/types";
import { fmtDuration, parseDuration } from "@/lib/duration";
import { DEFAULT_CATEGORY_ROWS, liveCategories, liveCategory, type SpendCategoryRow } from "@/lib/spending";
import { sessionKey } from "@/lib/liftoff";
import { parseWorkoutCsv } from "@/lib/parseWorkoutCsv";
import { workoutImportSummary } from "@/lib/workoutImportSummary";
import { foodEstimateError, foodWarnings, leetcodeWarnings, LIMITS, portionWarnings, runWarnings, weightWarnings } from "@/lib/validate";
import { moneyTyped } from "@/lib/moneyTyped";
import type { MissingField } from "./cards";
import { closest, nameScore } from "./fuzzy";
import { matchTitle } from "./lcMatch";
import { CADENCES, cadenceIn, priceLabel, type Cadence } from "@/lib/subscriptions";
import { DEFAULT_EXPERIENCE_ROWS } from "@/lib/experiences";
import { appliedStatus, DEFAULT_STATUS_ROWS, statusOf } from "@/lib/applicationStatuses";
import { liveMatch, liveNames, type ListRow } from "@/lib/ownerLists";
import type { CustomJournal } from "@/lib/journals";
import { mealSpend, type LinkedSpend } from "@/lib/savedSpendLinks";
import { normalizeCapture } from "@/lib/capture/normalizeCapture";
import { readCaptureDuplicates } from "@/lib/capture/readCaptureDuplicates";
import { sealForUser } from "@/lib/privateJournals/sealForUser";
import { isEnvelope } from "@/lib/privateJournals/isEnvelope";
import { PRIVATE_KINDS } from "@/lib/privateJournals/PRIVATE_KINDS";
import { PRIVATE_ENTRY } from "@/lib/privateJournals/PRIVATE_ENTRY";
import { EOD_UNAVAILABLE } from "@/lib/EOD_UNAVAILABLE";
import type { JournalReceipt } from "./JournalReceipt";
import type { SavedView } from "./SavedView";
import { journalReceiptLabel } from "./journalReceiptLabel";
import { JOURNAL_HINT } from "./JOURNAL_HINT";

export type Db = SupabaseClient<Database>;

export interface SavedMeal {
  id: string;
  name: string;
  aliases: string[];
  unit: string;
  /** Dollars per portion. When set, logging the meal also logs spending (unless linked). */
  price?: number | null;
  /** The saved spending linked to it: logging the meal logs it too, in place of the price. */
  spend?: LinkedSpend | null;
  /** Ingredient tags: servings of a library food per portion. Empty when untagged. */
  items: { foodId: string; servings: number }[];
}

/** A food in the owner's library. */
export interface LibFood {
  id: string;
  name: string;
  aliases: string[];
  unit: string;
}

export interface Ctx {
  db: Db;
  text: string; // the owner's message, exactly as sent
  today: string; // logical date in the owner's timezone
  /** The owner's wall clock ("HH:MM") when the message came in; used to read "at 3" as the next 3. */
  clock?: string;
  meals: SavedMeal[];
  foods: LibFood[];
  /** Archived tab keys (settings.archived_tabs). Chat refuses to write to these. */
  archived?: ReadonlySet<string>;
  /** Whether this is the owner (is_owner()), for what an archived owner-only tab's refusal says. */
  owner?: boolean;
  /** The tab chip the owner picked for this message, if any: only its tools apply. */
  tab?: import("@/lib/tabs").ChatTab;
  /** Saved spendings (Finances > Spending), for log_saved_spend. */
  savedSpends?: SavedSpendRow[];
  /** The owner's spending categories (removed ones too), for log_spending. The starting list when unset. */
  spendCategories?: SpendCategoryRow[];
  /** The owner's application statuses (removed ones too). The starting list when unset. */
  statuses?: ListRow[];
  /** The owner's Recommendations categories (removed ones too). The starting list when unset. */
  experienceCategories?: ListRow[];
  /** The switches that are on (user_features). Tools in TOOL_FEATURE are offered only while theirs is; none when unset. */
  features?: ReadonlySet<Feature>;
  /** User-created custom journals (public.journals), for prefix routing and add_note. */
  customJournals?: CustomJournal[];
  /**
   * Told each journal entry's words a reading would save, so /api/chat can keep them out of
   * Chat history for an account with private journals on.
   */
  onJournalText?: (body: string) => void;
  /** The answer to Chat's "Which journal?" card: a destination key (lib/agent/journalDestinations.ts). */
  journal?: string;
  /** The day that card was asked on, so an entry picked after the 4am change keeps its day. */
  journalDate?: string;
}

export interface SavedSpendRow {
  id: string;
  name: string;
  aliases: string[];
  amount: number | null; // null: asked each time
  category: string;
  /** The live saved meal it's linked to: logging it logs the meal too. */
  meal?: { id: string; name: string } | null;
}

/** Arguments after code checks: everything a commit needs. Stored in pending_proposals. */
export type Resolved = { [key: string]: Json };
type Input = Record<string, unknown>;

export type Check =
  | { status: "ready"; resolved: Resolved; fields: [string, string][]; warnings: string[] }
  | { status: "missing"; resolved: Resolved; title: string; missing: MissingField[] }
  | { status: "ambiguous"; options: { resolved: Resolved; fields: [string, string][] }[]; title?: string }
  | { status: "invalid"; detail: string };

/** A further write's card. `notSaved`: a line saying part of it wasn't written, never shown as saved. */
export type AlsoSaved = { label: string; actionId: string | null; view?: SavedView; notSaved?: true };

export type Commit =
  | {
      status: "saved";
      label: string;
      actionId: string | null;
      /** A follow-up the owner can take, shown as its own card (e.g. add the missing application). */
      offer?: { tool: string; resolved: Resolved; title: string; missing: MissingField[] };
      /** Further writes made by the same commit, each shown as its own saved card with its own Undo. */
      also?: AlsoSaved[];
      /** A Google Calendar event this commit created: Undo deletes it there (it isn't in the actions log). */
      googleEvent?: { calendarId: string; eventId: string };
      /**
       * Writes to make after this one, each through the normal commit path (its own Undo,
       * confirm card or failure). Save EOD uses it for tab entries (a run, a weigh-in).
       */
      then?: { tool: string; resolved: Resolved }[];
      /** A journal entry's receipt: destination and date, never the words. */
      journal?: JournalReceipt;
      /** How the saved card reads (lib/agent/SavedView.ts). */
      view?: SavedView;
    }
  | { status: "confirm"; title: string; changes: Change[]; tool: string; resolved: Resolved }
  /** Nothing written yet: a value is still needed (asked on a card, then committed again). */
  | { status: "missing"; title: string; missing: MissingField[]; tool: string; resolved: Resolved }
  | { status: "failed"; detail?: string };

export interface ToolDef {
  name: string;
  display: string; // shown on option chips
  /** Omitted for internal tools that only exist as proposals (e.g. update_weight). */
  definition?: Anthropic.Tool;
  check?(input: Input, ctx: Ctx): Promise<Check>;
  commit(r: Resolved, db: Db): Promise<Commit>;
  /** Merges values from a missing-fields card. Returns a message when they're not usable. */
  fill?(r: Resolved, values: Input): Resolved | string;
  /**
   * For tools that always ask before saving (not because anything looks wrong): the card's
   * question and button, in place of the warning wording. Its `warnings` are then the summary.
   */
  confirm?: { title: string; action: string };
}

// ---- Helpers ---------------------------------------------------------------------

const daysAgo = { type: ["integer", "null"], description: "Only when the owner names another day: yesterday = 1, two days ago = 2. Otherwise null." };
const confidence = { type: "number", description: "0 to 1: how sure you are this message belongs to this tool with these fields." };

function dateFor(input: Input, today: string) {
  const n = input.days_ago;
  return typeof n === "number" && Number.isInteger(n) && n > 0 && n <= 60 ? addDays(today, -n) : today;
}

/** The owner's own words for `s`, or null if they don't appear in the message. */
export function verbatim(s: unknown, text: string): string | null {
  if (typeof s !== "string" || !s.trim()) return null;
  const i = text.toLowerCase().indexOf(s.toLowerCase());
  return i >= 0 ? text.slice(i, i + s.length) : null;
}

/** True when `n` is literally one of the numbers the owner typed. */
export function typed(n: unknown, text: string): n is number {
  if (typeof n !== "number" || !Number.isFinite(n)) return false;
  return (text.match(/\d+(?:\.\d+)?/g) ?? []).some((t) => Number(t) === n);
}

// A grams number with no macro named is protein, the macro the owner tracks: "40g", "40 grams",
// "320 calories 40gs snack". Counted when nothing names it otherwise, when it's written "gs", or
// when it comes after the calories. Not an amount of food ("200g chicken"), not another macro
// ("30g carbs", "fat 12g"), not more than the calories allow, and only when there's exactly
// one such number: nothing is guessed.
const GRAMS = /(\d+(?:\.\d+)?)\s*(gs|g|grams?)\b/gi;
const OTHER_MACRO_AFTER = /^\s*(?:of\b|carbs?\b|c\b|fats?\b|f\b|fiber\b|sugars?\b|serving\b|portion\b)/i;
const OTHER_MACRO_BEFORE = /\b(?:carbs?|c|fats?|f|fiber|sugars?|serving|portion)\s*[:=]?\s*$/i;
const NOT_A_FOOD = /^\s*(?:$|[,.;:)+&]|(?:and|cal|kcal|calories|protein|p)\b|\d)/i;
const CALORIES = /\d+(?:\.\d+)?\s*(?:cal|kcal|calories)\b/i;

/** Protein from a bare "40g", unless that number already went to another field. */
export function bareProteinG(text: string, taken: (number | null)[] = []): number | null {
  const cal = text.match(CALORIES);
  const hits = [...text.matchAll(GRAMS)].filter((m) => {
    const after = text.slice(m.index! + m[0].length);
    if (OTHER_MACRO_AFTER.test(after) || OTHER_MACRO_BEFORE.test(text.slice(0, m.index))) return false;
    return NOT_A_FOOD.test(after) || m[2].toLowerCase() === "gs" || (cal != null && cal.index! < m.index!);
  });
  if (hits.length !== 1) return null;
  const n = Number(hits[0][1]);
  // Protein is 4 cal/g: more grams than the calories allow is an amount of food, not protein.
  const kcal = cal ? Number(cal[0].match(/\d+(?:\.\d+)?/)![0]) : null;
  if (kcal != null && n * 4 > kcal) return null;
  return taken.includes(n) ? null : n;
}

/** "28:14" -> 28.23, "1:02:05" -> 62.08, "1h 13m" -> 73, "20 minutes" -> 20. Null when unreadable. */
export function parseMinutes(t: string | null): number | null {
  const secs = t ? parseDuration(t) : null;
  return secs == null ? null : Math.round((secs / 60) * 100) / 100;
}

export type RpcOut = {
  status?: string; row?: Record<string, unknown>; action_id?: string | null; existing?: Record<string, unknown>;
  /** log_saved_meal on a priced or linked meal: the spending row it also logged. */
  spending?: Record<string, unknown> | null; spending_action_id?: string | null;
  /** log_saved_meal: the linked saved spending, when it has no amount and none was given (so no spending was logged). */
  spend_missing?: Record<string, unknown> | null;
  /** log_saved_meal: where its spending came from, the linked saved spending or the meal's price. */
  spend_source?: "link" | "price" | null;
  /** log_saved_spend linked to a meal: the food entry it also logged (action_id is then that entry's, which undoes both). */
  food?: Record<string, unknown> | null; food_action_id?: string | null;
};

/** The owner typed an amount ("$14", "spent", "paid"): chat's log_spending covers the money. */
const TYPED_SPEND = /\b(?:spent|spend|paid|bought)\b|\$\s?\d/i;

/** A write function's result, or null when the call failed. */
export async function rpc(db: Db, fn: string, args: Record<string, unknown>): Promise<RpcOut | null> {
  // Function names and args come from code, never the model; the generated types can't
  // express a dynamic name, so the call is typed loosely here.
  const { data, error } = await (db.rpc as unknown as (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>)(fn, args);
  return error ? null : (data as RpcOut);
}

// ---- Food and spending writes ------------------------------------------------------------
// The database calls chat's food and spending tools make, shared with the Claude connector
// (lib/connector/food.ts). `tool` is what the actions log records as the writer.

/** A library food: its macros times the servings, computed by the database. */
export const saveFoodItem = (db: Db, a: { date: unknown; foodId: unknown; servings: unknown }, tool: string) =>
  rpc(db, "log_food_item", { p_date: a.date, p_food_id: a.foodId, p_servings: a.servings, p_tool: tool });

/** A one-off entry with the macros as given. */
export const saveTypedFood = (
  db: Db,
  a: { date: unknown; description: unknown; calories: unknown; protein_g: unknown; carbs_g?: unknown; fat_g?: unknown },
  tool: string,
) =>
  rpc(db, "log_food", {
    p_date: a.date, p_description: a.description, p_calories: a.calories, p_protein_g: a.protein_g,
    p_carbs_g: a.carbs_g ?? null, p_fat_g: a.fat_g ?? null, p_tool: tool,
  });

/** A confirmed food estimate (midpoint + range + is_estimate = true). */
export const saveFoodEstimate = (
  db: Db,
  a: { date: unknown; description: unknown; calories_low: unknown; calories_high: unknown; protein_low: unknown; protein_high: unknown; carbs_g?: unknown; fat_g?: unknown },
  tool: string,
) =>
  rpc(db, "log_food_estimate", {
    p_date: a.date, p_description: a.description,
    p_calories_low: a.calories_low, p_calories_high: a.calories_high,
    p_protein_low: a.protein_low, p_protein_high: a.protein_high,
    ...(a.carbs_g != null || a.fat_g != null ? { p_macros: { carbs: a.carbs_g ?? null, fat: a.fat_g ?? null } } : {}),
    p_tool: tool,
  });

/**
 * A saved meal times the portions. `spend`: a meal linked to a saved spending logs that (its
 * amount, or `spendEach`, × portions), else a priced meal logs its price; linked to the entry.
 */
export const saveSavedMeal = (
  db: Db,
  a: {
    date: unknown; mealId: unknown; portions: unknown; minus: unknown; spend: boolean; spendEach?: number | null; requireAmount?: boolean;
    /** The saved spending `spendEach` was asked for: if the meal's link moved since, nothing is written (link_changed). */
    spendFor?: string | null;
  },
  tool: string,
) =>
  rpc(db, "log_saved_meal", {
    p_date: a.date, p_meal_id: a.mealId, p_portions: a.portions, p_tool: tool, p_minus: a.minus, p_spend: a.spend,
    ...(a.spendEach != null ? { p_spend_amount: a.spendEach } : {}),
    // requireAmount: a linked saved spending with no amount returns missing_amount, writing nothing.
    ...(a.requireAmount ? { p_require_amount: true } : {}),
    ...(a.spendEach != null && a.spendFor ? { p_spend_for: a.spendFor } : {}),
  });

/** Money spent. `foodLogId` links it to a food entry, so the two are undone and moved together. */
export const saveSpending = (db: Db, a: { date: unknown; amount: unknown; what: unknown; category: unknown; foodLogId?: string }, tool: string) =>
  rpc(db, "log_spending", {
    p_date: a.date, p_amount: a.amount, p_what: a.what, p_category: a.category, p_tool: tool,
    ...(a.foodLogId ? { p_food_log_id: a.foodLogId } : {}),
  });

/** A new saved meal (one portion with fixed macros). { status: "conflict" } when the name is taken. */
export const saveNewMeal = (
  db: Db, a: { name: unknown; aliases: unknown; unit: unknown; calories: unknown; protein_g: unknown }, tool: string,
) =>
  rpc(db, "save_meal", {
    p_name: a.name, p_aliases: a.aliases, p_portion_unit: a.unit, p_calories: a.calories, p_protein_g: a.protein_g, p_tool: tool,
  });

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

// ---- Notes and reminders writes ----------------------------------------------------------
// Shared with the Claude connector (lib/connector/notes.ts, reminders.ts). The text is saved as given.

/**
 * A note of one kind (content, journal, personal, talos, or custom with journalId). A journal
 * entry is sealed to the user's public key when they have private journals on (sealForUser).
 * Throws when it can't tell whether to seal.
 */
export const saveNote = async (db: Db, a: { kind: unknown; date: unknown; body: unknown; journalId?: string | null }, tool: string) =>
  rpc(db, "add_note", {
    p_kind: a.kind, p_date: a.date, p_body: typeof a.body === "string" ? await sealForUser(db, a.kind, a.body) : a.body, p_tool: tool,
    ...(a.journalId ? { p_journal_id: a.journalId } : {}),
  });

/** A general reminder. `surface` is its "show from" day (a long-term reminder); left out, it's an ordinary one. */
export const saveReminder = (db: Db, a: { body: unknown; due: unknown; date: unknown; surface?: unknown }, tool: string) =>
  rpc(db, "add_reminder", {
    p_body: a.body, p_due: a.due, p_date: a.date, ...(a.surface !== undefined ? { p_surface: a.surface } : {}), p_tool: tool,
  });

/** A "To apply" entry. { status: "conflict" } when the same company and position is already open. */
export const saveApplicationReminder = (db: Db, a: { company: unknown; position: unknown; date: unknown }, tool: string) =>
  rpc(db, "add_application_reminder", { p_company: a.company, p_position: a.position, p_date: a.date, p_tool: tool });

const num = (v: unknown) => Number(v);
const g = (v: unknown) => (Number.isInteger(num(v)) ? String(num(v)) : num(v).toFixed(1));

// Saved cards' views (lib/agent/SavedView.ts), from the stored rows.
const weightView = (row: Record<string, unknown>): SavedView => ({
  title: "Weight saved", value: `${num(row.weight_lb).toFixed(1)} lb`, detail: fmtDay(String(row.logical_date)), date: String(row.logical_date),
});
const spendView = (row: Record<string, unknown>): SavedView => ({
  title: "Spending saved", value: `$${num(row.amount).toFixed(2)} · ${String(row.what)}`, detail: String(row.category),
});
const foodView = (row: Record<string, unknown>, date: unknown, macros: string): SavedView => ({
  title: "Food saved", value: String(row.description), detail: `${macros} · ${fmtDay(String(row.logical_date ?? date))}`, date: String(row.logical_date ?? date),
});
const itemMacros = (row: Record<string, unknown>) => `${g(row.amount)} ${row.unit} · ${row.calories} cal · ${g(row.protein_g)} g protein`;
const applicationView = (row: Record<string, unknown>): SavedView => ({
  title: "Application saved", value: `${row.company} — ${row.position}`, detail: String(row.status), date: String(row.applied_date),
  ...(row.id != null ? { recordId: String(row.id) } : {}),
});

// ---- Shared weight writes ----------------------------------------------------------
// Chat and the MCP connector both write weights through these. `tool` is what the
// actions log records as the writer ("log_weight" for chat, "mcp:log_weight" for the connector).

export type WeightWrite = { status?: string; row?: Record<string, unknown>; action_id?: string | null; existing?: Record<string, unknown> };

/** save_weight: inserts the day's weight, or returns { status: "conflict", existing } when the day has one. Null on a database error. */
export async function saveWeight(db: Db, w: { date: Json; weight_lb: Json; note: Json }, tool: string): Promise<WeightWrite | null> {
  return rpc(db, "save_weight", { p_date: w.date, p_weight_lb: w.weight_lb, p_note: w.note, p_tool: tool });
}

/** update_weight: replaces an existing weight row's fields, logged as an edit (Undo restores the old value). Null on a database error. */
export async function replaceWeight(db: Db, w: { id: Json; date: Json; weight_lb: Json; note: Json }, tool: string): Promise<WeightWrite | null> {
  return rpc(db, "update_weight", { p_id: w.id, p_date: w.date, p_weight_lb: w.weight_lb, p_note: w.note, p_tool: tool });
}

// ---- Tools -----------------------------------------------------------------------

const logWeight: ToolDef = {
  name: "log_weight",
  display: "Weight",
  definition: {
    name: "log_weight",
    description:
      "The owner's body weight in pounds from a weigh-in, e.g. 'weighed in at 169', '168.4 this morning'. " +
      "Not for lifting weights or sets ('bench 155'), and not for food.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["weight_lb", "days_ago", "note", "confidence"],
      properties: {
        weight_lb: { type: "number", description: "The number the owner wrote, unchanged." },
        days_ago: daysAgo,
        note: { type: ["string", "null"], description: "Remark the owner added about this weigh-in, copied exactly from the message. Null if none." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    if (!typed(input.weight_lb, ctx.text)) return { status: "invalid", detail: "No weight found in the message." };
    const lb = input.weight_lb as number;
    const date = dateFor(input, ctx.today);
    const note = verbatim(input.note, ctx.text);
    const prev = await ctx.db.from("weights").select("weight_lb").is("deleted_at", null).lt("logical_date", date)
      .order("logical_date", { ascending: false }).limit(1);
    const previous = prev.data?.[0] ? Number(prev.data[0].weight_lb) : null;
    const fields: [string, string][] = [["Weight", `${lb} lb`], ["Date", fmtDay(date)]];
    if (note) fields.push(["Note", note]);
    return { status: "ready", resolved: { date, weight_lb: lb, note }, fields, warnings: weightWarnings(lb, previous) };
  },
  async commit(r, db) {
    const out = await saveWeight(db, { date: r.date, weight_lb: r.weight_lb, note: r.note }, "log_weight");
    if (!out) return { status: "failed" };
    if (out.status === "conflict" && out.existing) {
      const e = out.existing;
      return {
        status: "confirm",
        title: `Update ${fmtDay(String(r.date))} weight?`,
        changes: [{ field: "Weight", from: `${g(e.weight_lb)} lb`, to: `${g(r.weight_lb)} lb` }],
        tool: "update_weight",
        resolved: { id: String(e.id), date: r.date, weight_lb: r.weight_lb, note: r.note ?? (e.note as string | null) ?? null },
      };
    }
    const row = out.row!;
    return { status: "saved", label: `Weight ${num(row.weight_lb).toFixed(1)} lb, ${fmtDay(String(row.logical_date))}`, actionId: out.action_id ?? null, view: weightView(row) };
  },
};

const KM_PER_MI = 1.609344;

const logRun: ToolDef = {
  name: "log_run",
  display: "Run",
  definition: {
    name: "log_run",
    description:
      "A run the owner did, with distance and time, e.g. 'ran 3.1 miles in 27:30', '5k in 26 min', 'did 4 mi, 36:10'. " +
      "Copy the distance and time exactly as written; code converts units. Not for lifting or walking steps.",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["distance", "unit", "time_text", "note", "days_ago", "confidence"],
      properties: {
        distance: { type: ["number", "null"], description: "The distance number the owner typed ('5k' = 5). Null if not said." },
        unit: { anyOf: [{ type: "string", enum: ["mi", "km"] }, { type: "null" }], description: "mi for miles, km for km or 'k'. Null if not said." },
        time_text: { type: ["string", "null"], description: "The time exactly as written, e.g. '27:30', '26 min', '1:02:05'. Null if not said." },
        note: { type: ["string", "null"], description: "Any remark about the run, copied exactly. Null if none." },
        days_ago: daysAgo,
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const date = dateFor(input, ctx.today);
    const typedDistance = typed(input.distance, ctx.text) && (input.distance as number) > 0 ? (input.distance as number) : null;
    const km = input.unit === "km";
    const miles = typedDistance == null ? null : Math.round((km ? typedDistance / KM_PER_MI : typedDistance) * 100) / 100;
    const timeText = verbatim(input.time_text, ctx.text);
    const seconds = timeText ? parseDuration(timeText) : null;
    const note = verbatim(input.note, ctx.text);
    const resolved: Resolved = { date, miles, seconds, note };
    const missing: MissingField[] = [];
    if (miles == null) missing.push({ name: "miles", label: "Distance (mi)" });
    if (!seconds) missing.push({ name: "time", label: "Time (e.g. 27:30)", type: "text" });
    if (missing.length) return { status: "missing", resolved, title: "Log run", missing };
    const fields: [string, string][] = [
      ["Distance", km ? `${typedDistance} km (${miles} mi)` : `${miles} mi`],
      ["Time", fmtDuration(seconds!)],
      ["Pace", `${fmtDuration(seconds! / miles!)}/mi`],
      ["Date", fmtDay(date)],
    ];
    if (note) fields.push(["Note", note]);
    return { status: "ready", resolved, fields, warnings: runWarnings(miles!, seconds!) };
  },
  fill(r, values) {
    const out = { ...r };
    if (out.miles == null) {
      const v = Number(values.miles);
      if (!Number.isFinite(v) || v <= 0) return "Distance must be more than 0.";
      out.miles = v;
    }
    if (!out.seconds) {
      const s = parseDuration(String(values.time ?? ""));
      if (!s) return "Time must look like 27:30, 1:02:05 or 27 min.";
      out.seconds = s;
    }
    return out;
  },
  async commit(r, db) {
    const out = await rpc(db, "log_run", { p_date: r.date, p_distance_mi: r.miles, p_duration_sec: r.seconds, p_note: r.note, p_tool: "log_run" });
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const row = out.row;
    const miles = num(row.distance_mi);
    const secs = num(row.duration_sec);
    const cal = row.calories_est == null ? "" : `, ~${row.calories_est} cal est.`;
    return {
      status: "saved",
      label: `Run ${g(miles)} mi in ${fmtDuration(secs)} (${fmtDuration(secs / miles)}/mi)${cal}, ${fmtDay(String(row.logical_date))}`,
      actionId: out.action_id ?? null,
      view: {
        title: "Run saved", value: `${g(miles)} mi in ${fmtDuration(secs)}`,
        detail: `${fmtDuration(secs / miles)}/mi${cal} · ${fmtDay(String(row.logical_date))}`, date: String(row.logical_date),
      },
    };
  },
};

// ---- Spending (logged from chat; chat never reads the bank side of Finances) -----------

const logSpending: ToolDef = {
  name: "log_spending",
  display: "Spending",
  definition: {
    name: "log_spending",
    description:
      "Money the owner spent, with the amount: 'spent $12 on lunch', 'uber home 18.40', 'chipotle bowl $14.50', 'paid 40 for the textbook'. " +
      "One call per purchase. If it's food or drink they ate, also call log_food for the food itself. Not a subscription (add_subscription).",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["amount", "what", "category", "days_ago", "confidence"],
      properties: {
        amount: { type: ["number", "null"], description: "The amount the owner typed, unchanged (14.5 for '$14.50'). Null if not said." },
        what: { type: "string", description: "What they bought or paid for, copied exactly as written ('chipotle bowl', 'uber home'), without the amount." },
        // The enum is the owner's live list, filled in per message (withOwnerLists).
        category: { type: "string", enum: liveCategories(DEFAULT_CATEGORY_ROWS), description: "The closest of the owner's categories for what was bought. 'Other' if none fits." },
        days_ago: daysAgo,
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const what = verbatim(input.what, ctx.text);
    if (!what) return { status: "invalid", detail: "Couldn't tell what the money was spent on." };
    const date = dateFor(input, ctx.today);
    // Only a number the owner actually typed; never an estimate.
    const amount = typed(input.amount, ctx.text) && (input.amount as number) > 0 ? Math.round((input.amount as number) * 100) / 100 : null;
    const category = liveCategory(ctx.spendCategories ?? DEFAULT_CATEGORY_ROWS, input.category) ?? "Other";
    const resolved: Resolved = { what, amount, category, date };
    if (amount == null) return { status: "missing", resolved, title: `Spending: ${what}`, missing: [{ name: "amount", label: "Amount ($)" }] };
    const fields: [string, string][] = [["What", what], ["Amount", `$${amount.toFixed(2)}`], ["Category", category], ["Date", fmtDay(date)]];
    return { status: "ready", resolved, fields, warnings: amount > 1000 ? [`$${amount.toFixed(2)} is a lot for one purchase.`] : [] };
  },
  fill(r, values) {
    const v = Number(values.amount);
    if (!Number.isFinite(v) || v <= 0) return "Amount must be more than 0.";
    return { ...r, amount: Math.round(v * 100) / 100 };
  },
  async commit(r, db) {
    const out = await saveSpending(db, { date: r.date, amount: r.amount, what: r.what, category: r.category }, "log_spending");
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    return { status: "saved", label: `Spent $${num(out.row.amount).toFixed(2)}, ${String(out.row.what)} (${String(out.row.category)})`, actionId: out.action_id ?? null, view: spendView(out.row) };
  },
};

// ---- Saved spendings (Finances > Spending) -----------------------------------------------

const money = (n: number) => `$${n.toFixed(2)}`;

const logSavedSpend: ToolDef = {
  name: "log_saved_spend",
  display: "Saved spending",
  definition: {
    name: "log_saved_spend",
    description:
      "One of the owner's saved spendings (see the saved spendings list), named in the message: 'chipotle', 'got my usual latte', " +
      "'2 day passes'. Use only when the owner names a saved spending or one of its other names; any other purchase is log_spending. " +
      "amount only when the owner typed a price for this purchase ('latte, 6.25 today').",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["name", "count", "amount", "days_ago", "confidence"],
      properties: {
        name: { type: "string", description: "The saved spending's name or other name, as the owner wrote it." },
        count: { type: ["number", "null"], description: "How many, if said ('2 lattes' = 2). Null if not said." },
        amount: { type: ["number", "null"], description: "A price the owner typed for this purchase, unchanged. Null if not said." },
        days_ago: daysAgo,
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const list = ctx.savedSpends ?? [];
    const q = norm(String(input.name ?? ""));
    if (!q) return { status: "invalid", detail: "No saved spending named." };
    const count = typeof input.count === "number" && input.count > 0 && input.count <= 20 ? input.count : 1;
    // Only a price the owner actually typed overrides the saved one; never an estimate.
    const typedAmount = typed(input.amount, ctx.text) && (input.amount as number) > 0 ? Math.round((input.amount as number) * 100) / 100 : null;
    const date = dateFor(input, ctx.today);
    const resolvedFor = (s: SavedSpendRow): Resolved => ({ saved_id: s.id, name: s.name, category: s.category, count, amount: typedAmount, date });
    const fieldsFor = (s: SavedSpendRow, each: number): [string, string][] => [
      ["What", s.name], ["Amount", count === 1 ? money(each) : `${money(each * count)} (${count} × ${money(each)})`], ["Category", s.category], ["Date", fmtDay(date)],
      // Linked to a saved meal: logging it logs the meal too.
      ...(s.meal ? [["Also logs", count === 1 ? s.meal.name : `${s.meal.name} × ${count}`] as [string, string]] : []),
    ];

    const names = (s: SavedSpendRow) => [s.name, ...s.aliases].map(norm);
    const exact = list.filter((s) => names(s).includes(q));
    if (exact.length === 1) {
      const s = exact[0];
      const each = typedAmount ?? s.amount;
      if (each == null) return { status: "missing", resolved: resolvedFor(s), title: `Spending: ${s.name}`, missing: [{ name: "amount", label: "Amount ($)" }] };
      return { status: "ready", resolved: resolvedFor(s), fields: fieldsFor(s, each), warnings: each * count > 1000 ? [`${money(each * count)} is a lot for one purchase.`] : [] };
    }
    // Not one exact name: offer the closest (never log on a guess). Ones with no amount
    // can't be offered without a price, so they need the price typed.
    const partial = list.filter((s) => names(s).some((n) => n.length >= 3 && (n.includes(q) || q.includes(n))));
    const fuzzy = closest(q, list, (s) => [s.name, ...s.aliases]).map((x) => x.item);
    const score = (s: SavedSpendRow) => Math.max(...[s.name, ...s.aliases].map((n) => nameScore(q, n)));
    const pool = exact.length ? exact : [...new Map([...partial, ...fuzzy].map((s) => [s.id, s])).values()].sort((a, b) => score(b) - score(a));
    const options = pool.slice(0, 3).filter((s) => (typedAmount ?? s.amount) != null)
      .map((s) => ({ resolved: resolvedFor(s), fields: fieldsFor(s, (typedAmount ?? s.amount)!) }));
    if (!pool.length) return { status: "invalid", detail: `No saved spending like "${input.name}".` };
    if (!options.length) return { status: "invalid", detail: `${pool[0].name} has no saved amount. Say how much it was.` };
    return { status: "ambiguous", title: "Did you mean…", options };
  },
  fill(r, values) {
    const v = Math.round(Number(values.amount) * 100) / 100;
    if (!Number.isFinite(v) || v <= 0) return "Amount must be more than 0.";
    return { ...r, amount: v };
  },
  async commit(r, db) {
    const out = await rpc(db, "log_saved_spend", { p_date: r.date, p_id: r.saved_id, p_count: r.count ?? 1, p_amount: r.amount ?? null, p_tool: "log_saved_spend" });
    if (out?.status === "missing_amount") return { status: "missing", tool: "log_saved_spend", resolved: r, title: `Spending: ${String(r.name ?? "")}`, missing: [{ name: "amount", label: "Amount ($)" }] };
    if (out?.status === "not_found") return { status: "failed", detail: "That saved spending was deleted." };
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    // Linked to a meal: the food entry came with it, and the card's Undo (its action) takes both back.
    const food = out.food ? `, plus ${itemLabel(out.food)}` : "";
    const view = spendView(out.row);
    return {
      status: "saved", label: `Spent $${num(out.row.amount).toFixed(2)}, ${String(out.row.what)} (${String(out.row.category)})${food}`, actionId: out.action_id ?? null,
      view: out.food ? { ...view, detail: `${view.detail} · plus ${String(out.food.description)}` } : view,
    };
  },
};

// ---- End of day (EOD) ------------------------------------------------------------------
// Never offered to the model: /api/eod builds the proposal from the owner's answers, and
// "Save EOD" commits it here, every entry in one database transaction (save_eod).

const NOTE_LABEL: Record<string, string> = { journal: "Work journal", personal: "Personal journal", uncategorized: "Uncategorized", custom: "Custom journal", content: "Content idea", talos: "Talos improvement" };
const clip = (s: string) => (s.length > 60 ? `${s.slice(0, 60)}…` : s);
type EodSaved = { status?: string; saved?: { table: string; row: Record<string, unknown>; action_id: string | null }[] };

/** A journal entry is labelled by where it went and its day, never its words: the card is kept in Chat history. */
const eodLabel = (x: NonNullable<EodSaved["saved"]>[number], date: string) => {
  if (x.table === "notes" && PRIVATE_KINDS.includes(String(x.row.kind))) return journalReceiptLabel(NOTE_LABEL[String(x.row.kind)] ?? "Journal", String(x.row.logical_date ?? date));
  if (x.table === "notes") return `${NOTE_LABEL[String(x.row.kind)] ?? "Note"}: ${isEnvelope(x.row.body) ? PRIVATE_ENTRY : clip(String(x.row.body))}`;
  if (x.table === "reminders") return `Done: ${clip(String(x.row.body))}`;
  if (x.table === "eod_answers") return `${clip(String(x.row.prompt))}: ${clip(String(x.row.body))}`;
  return `Spent $${num(x.row.amount).toFixed(2)}, ${String(x.row.what)} (${String(x.row.category)})`;
};

const saveEod: ToolDef = {
  name: "save_eod",
  display: "End of day",
  // The reminders ticked on the card ("done": comma-separated ids). Only ones the card
  // offered count, so a request can't complete some other reminder.
  fill(r, values) {
    const offered = new Set(((r.reminders ?? []) as { id: string }[]).map((x) => x.id));
    const done = String(values.done ?? "").split(",").map((s) => s.trim()).filter((id) => offered.has(id));
    return { ...r, done: [...new Set(done)] };
  },
  // Journals, notes, spending, own-log answers and ticked reminders: one transaction. Tab
  // entries (a run, a weigh-in) follow, each through that tab's own tool (Commit.then).
  async commit(r, db) {
    // The owner's alone for now: a proposal made before that, or by hand, saves nothing for anyone else.
    const owner = await db.rpc("is_owner");
    if (owner.error || owner.data !== true) return { status: "failed", detail: EOD_UNAVAILABLE };
    // Estimates are never silently committed inside Save EOD; they get their own confirm card.
    const then = ((r.entries ?? []) as { tool: string; resolved: Resolved }[]).filter((e) => TOOLS[e.tool] && e.tool !== "log_food_estimate");
    const own = [r.notes, r.spending, r.answers, r.done].some((x) => Array.isArray(x) && x.length > 0);
    if (!own) {
      if (!then.length) return { status: "failed", detail: "Nothing to save: no entries and no reminders ticked." };
      return { status: "saved", label: `End of day: ${then.length} ${then.length === 1 ? "entry" : "entries"}`, actionId: null, then };
    }
    const notes = await Promise.all(((r.notes ?? []) as { kind: unknown; body: unknown }[]).map(async (n) =>
      typeof n.body === "string" ? { ...n, body: await sealForUser(db, n.kind, n.body) } : n));
    const out = (await rpc(db, "save_eod", {
      p_date: r.date, p_notes: notes, p_spending: r.spending ?? [], p_done: r.done ?? [], p_answers: r.answers ?? [], p_tool: "eod",
    })) as EodSaved | null;
    if (out?.status === "empty") return { status: "failed", detail: "Nothing to save: no entries and no reminders ticked." };
    if (out?.status !== "saved" || !out.saved?.length) return { status: "failed", detail: "Nothing was saved. Try again." };
    const cards = out.saved.map((x) => ({ label: eodLabel(x, String(r.date)), actionId: x.action_id ?? null }));
    return { status: "saved", label: cards[0].label, actionId: cards[0].actionId, also: cards.slice(1), ...(then.length ? { then } : {}) };
  },
};

// ---- Subscriptions -------------------------------------------------------------------
// These read and write public.subscriptions alone, through its own functions; nothing
// else in Finances (transactions, balances, holdings) is read or written from chat.

const CADENCE_OPTIONS = ["Monthly", "Yearly", "Weekly"];

const addSubscription: ToolDef = {
  name: "add_subscription",
  display: "Subscription",
  definition: {
    name: "add_subscription",
    description:
      "A recurring subscription the owner started paying for, e.g. 'bought Spotify premium, $11.99 a month', 'subscribed to ChatGPT Plus', " +
      "'got YouTube Premium 13.99/mo'. Not a one-off purchase, and not food.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["name", "amount", "cadence", "days_ago", "confidence"],
      properties: {
        name: { type: "string", description: "The subscription's name, copied exactly as the owner wrote it ('Spotify premium')." },
        amount: { type: ["number", "null"], description: "The price the owner typed, unchanged. Null if not said." },
        cadence: {
          anyOf: [{ type: "string", enum: ["monthly", "yearly", "weekly"] }, { type: "null" }],
          description: "How often it bills, only if the owner said ('a month', 'yearly', '/wk'). Null if not said.",
        },
        days_ago: daysAgo,
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const name = verbatim(input.name, ctx.text);
    if (!name) return { status: "invalid", detail: "No subscription name found in the message." };
    const date = dateFor(input, ctx.today);
    const amount = typed(input.amount, ctx.text) && (input.amount as number) > 0 ? (input.amount as number) : null;
    // Only a billing period the message actually names; never a default.
    const said = cadenceIn(ctx.text);
    const cadence = said && input.cadence === said ? said : null;
    const existing = await ctx.db.from("subscriptions").select("name, amount, cadence").is("deleted_at", null).is("cancelled_on", null);
    const dupe = existing.data?.find((s) => s.name.toLowerCase() === name.toLowerCase());
    if (dupe) return { status: "invalid", detail: `${dupe.name} is already in Subscriptions (${priceLabel({ amount: Number(dupe.amount), cadence: dupe.cadence as Cadence })}).` };
    const resolved: Resolved = { name, amount, cadence, date };
    const missing: MissingField[] = [];
    if (amount == null) missing.push({ name: "amount", label: "Price ($)" });
    if (cadence == null) missing.push({ name: "cadence", label: "Billed", type: "select", options: CADENCE_OPTIONS });
    if (missing.length) return { status: "missing", resolved, title: `Add ${name}`, missing };
    const fields: [string, string][] = [["Name", name], ["Price", priceLabel({ amount: amount!, cadence: cadence! })], ["Started", fmtDay(date)]];
    return { status: "ready", resolved, fields, warnings: amount! > 1000 ? [`$${amount} is a lot for a subscription.`] : [] };
  },
  fill(r, values) {
    const out = { ...r };
    if (out.amount == null) {
      const v = Number(values.amount);
      if (!Number.isFinite(v) || v <= 0) return "Price must be more than 0.";
      out.amount = Math.round(v * 100) / 100;
    }
    if (out.cadence == null) {
      const c = String(values.cadence ?? "").toLowerCase();
      if (!CADENCES.includes(c as Cadence)) return "Pick how often it bills.";
      out.cadence = c;
    }
    return out;
  },
  async commit(r, db) {
    const out = await rpc(db, "add_subscription", { p_name: r.name, p_amount: r.amount, p_cadence: r.cadence, p_date: r.date, p_tool: "add_subscription" });
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const row = out.row;
    return {
      status: "saved",
      label: `Subscription ${String(row.name)}, ${priceLabel({ amount: num(row.amount), cadence: row.cadence as Cadence })}`,
      actionId: out.action_id ?? null,
    };
  },
};

const cancelSubscription: ToolDef = {
  name: "cancel_subscription",
  display: "Cancel subscription",
  definition: {
    name: "cancel_subscription",
    description: "The owner cancelled or stopped a subscription, e.g. 'cancelled Netflix', 'unsubscribed from Hulu', 'stopped paying for ChatGPT'.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["name", "days_ago", "confidence"],
      properties: {
        name: { type: "string", description: "The subscription's name, copied exactly as the owner wrote it." },
        days_ago: daysAgo,
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const name = verbatim(input.name, ctx.text);
    if (!name) return { status: "invalid", detail: "No subscription name found in the message." };
    const date = dateFor(input, ctx.today);
    const res = await ctx.db.from("subscriptions").select("id, name, amount, cadence").is("deleted_at", null).is("cancelled_on", null);
    const subs = (res.data ?? []).map((s) => ({ ...s, amount: Number(s.amount), cadence: s.cadence as Cadence }));
    const hits = closest(name, subs, (s) => [s.name]);
    if (!hits.length) return { status: "invalid", detail: `No active subscription called "${name}".` };
    const option = (s: (typeof subs)[number]) => ({
      resolved: { id: s.id, name: s.name, date },
      fields: [["Name", s.name], ["Price", priceLabel(s)], ["Cancelled", fmtDay(date)]] as [string, string][],
    });
    // A clear match goes ahead; close calls are asked.
    if (hits.length > 1 && hits[1].score > hits[0].score - 0.15) {
      return { status: "ambiguous", title: "Which subscription?", options: hits.map((h) => option(h.item)) };
    }
    const o = option(hits[0].item);
    return { status: "ready", resolved: o.resolved, fields: o.fields, warnings: [] };
  },
  async commit(r, db) {
    const out = await rpc(db, "set_subscription_cancelled", { p_id: r.id, p_date: r.date, p_tool: "cancel_subscription" });
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    return { status: "saved", label: `Cancelled ${String(out.row.name)}, ${fmtDay(String(out.row.cancelled_on))}`, actionId: out.action_id ?? null };
  },
};

/** Only reachable from a confirm card ("Update today's weight?"). */
const updateWeight: ToolDef = {
  name: "update_weight",
  display: "Weight",
  async commit(r, db) {
    const out = await replaceWeight(db, { id: r.id, date: r.date, weight_lb: r.weight_lb, note: r.note }, "log_weight");
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    return { status: "saved", label: `Weight ${num(out.row.weight_lb).toFixed(1)} lb, ${fmtDay(String(out.row.logical_date))}`, actionId: out.action_id ?? null, view: weightView(out.row) };
  },
};

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

// ---- Food library lookups ------------------------------------------------------------

const namesOf = (f: { name: string; aliases: string[] }) => [f.name, ...f.aliases].map(norm);

/** The saved meals or foods whose name or an alias is exactly `q`, ignoring case and spacing. */
export function exactMatches<T extends { name: string; aliases: string[] }>(q: string, list: T[]): T[] {
  const k = norm(q);
  return k ? list.filter((x) => namesOf(x).includes(k)) : [];
}

/**
 * "guac" against the food list: an exact name or alias wins; otherwise the closest
 * names come back as options for the owner to pick. Never decides on a guess.
 */
function findFoods(q: string, foods: LibFood[]): { exact: LibFood | null; options: LibFood[] } {
  const k = norm(q);
  if (!k) return { exact: null, options: [] };
  const exact = exactMatches(k, foods);
  if (exact.length === 1) return { exact: exact[0], options: [] };
  if (exact.length > 1) return { exact: null, options: exact.slice(0, 3) };
  const partial = foods.filter((f) => [f.name, ...f.aliases].some((n) => wordsMatch(q, n)));
  const fuzzy = closest(k, foods, (f) => [f.name, ...f.aliases]).map((x) => x.item);
  const score = (f: LibFood) => Math.max(...[f.name, ...f.aliases].map((n) => nameScore(k, n)));
  const options = [...new Map([...partial, ...fuzzy].map((f) => [f.id, f])).values()].sort((a, b) => score(b) - score(a)).slice(0, 3);
  return { exact: null, options };
}

/**
 * One food for `q` from a list, or a message saying why not. Used inside a list the
 * owner gave (a meal's ingredients, "with a side tortilla"), where a single name
 * containing the words ("guac" -> "Chipotle Guacamole") is unambiguous.
 */
function pickFood(q: string, foods: LibFood[], where: string): LibFood | string {
  const found = findFoods(q, foods);
  if (found.exact) return found.exact;
  // Every meaningful word the owner used starts a word of exactly one name:
  // "guac" -> Chipotle Guacamole, "tortilla on the side" -> Chipotle Side Tortilla.
  const covered = foods.filter((f) => [f.name, ...f.aliases].some((n) => wordsMatch(q, n)));
  if (covered.length === 1) return covered[0];
  if (found.options.length > 1) return `"${q}" could be ${found.options.map((f) => f.name).join(" or ")}.`;
  if (found.options.length === 1) return `No "${q}" in ${where}. Did you mean ${found.options[0].name}?`;
  return `No "${q}" in ${where}.`;
}

const FILLER = new Set(["a", "an", "the", "of", "on", "with", "some", "my", "extra", "and"]);
/** Lowercase words without filler, singular-ish ("tortillas" -> "tortilla"). */
const wordsOf = (t: string) =>
  norm(t).split(/[^a-z0-9]+/).filter((w) => w && !FILLER.has(w)).map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));

/**
 * True when every word of `q` (3+ letters, filler dropped) starts a word of `name`.
 * Word-based on purpose: "egg" must not match "Fajita Veggies".
 */
function wordsMatch(q: string, name: string) {
  const qw = wordsOf(q);
  const nw = wordsOf(name);
  return qw.length > 0 && qw.every((w) => w.length >= 3 && nw.some((n) => n.startsWith(w)));
}

type ItemIn = { food?: unknown; servings?: unknown };
const listOf = (v: unknown) => (Array.isArray(v) ? (v as ItemIn[]) : []);
const servingsOf = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : fallback);
const countName = (servings: number, name: string) => (servings === 1 ? name : `${g(servings)}× ${name}`);

const itemSchema = (servingsHelp: string) => ({
  type: "object",
  additionalProperties: false,
  required: ["food", "servings"],
  properties: {
    food: { type: "string", description: "The food as the owner wrote it, e.g. 'guac'." },
    servings: { type: ["number", "null"], description: servingsHelp },
  },
});

const logSavedMeal: ToolDef = {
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

/** "Chipotle Side Tortilla × 2 serving: 640 cal, 16 g protein" from a food_log row. */
const itemLabel = (row: Record<string, unknown>) => `${row.description} × ${g(row.amount)} ${row.unit}: ${row.calories} cal, ${g(row.protein_g)} g protein`;

const logFood: ToolDef = {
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

const EXPLICIT_PROTEIN = /\d+(?:\.\d+)?\s*(?:g\s*)?protein\b/i;

const logFoodEstimate: ToolDef = {
  name: "log_food_estimate",
  display: "Food estimate",
  definition: {
    name: "log_food_estimate",
    description:
      "Estimate calories and protein as ranges for food or drink the owner ate ONLY when: " +
      "(1) it does not match any saved meal or library food in the context, and " +
      "(2) the owner did not type calorie or protein numbers (if they typed numbers, use log_food instead). " +
      "Copy name in the owner's own words. Set price only if they explicitly typed a dollar amount with $ (e.g. '$14.50'), otherwise null.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["name", "calories_low", "calories_high", "protein_low", "protein_high", "price", "days_ago", "confidence"],
      properties: {
        name: { type: "string", description: "Short name of the food, copied in the owner's own words." },
        calories_low: { type: "number", description: "Low end of the estimated calorie range." },
        calories_high: { type: "number", description: "High end of the estimated calorie range." },
        protein_low: { type: "number", description: "Low end of the estimated protein range in grams." },
        protein_high: { type: "number", description: "High end of the estimated protein range in grams." },
        price: { type: ["number", "null"], description: "Dollars the owner explicitly typed with a $ for this food (e.g. 14.5 for '$14.50'). Null if no $ amount was typed." },
        days_ago: daysAgo,
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const date = dateFor(input, ctx.today);
    const name = (verbatim(input.name, ctx.text) ?? (typeof input.name === "string" ? input.name : "")).trim();
    if (!name) return { status: "invalid", detail: "No food named." };
    const mealHit = exactMatches(name, ctx.meals)[0];
    if (mealHit) return { status: "invalid", detail: `${mealHit.name} is a saved meal. Log it by name instead of an estimate.` };
    const foodHit = exactMatches(name, ctx.foods)[0];
    if (foodHit) return { status: "invalid", detail: `${foodHit.name} is in your food list. Log it by name instead of an estimate.` };
    if (CALORIES.test(ctx.text) || EXPLICIT_PROTEIN.test(ctx.text) || bareProteinG(ctx.text) != null) {
      return { status: "invalid", detail: "Use the nutrition numbers you typed instead of estimating." };
    }
    const rangeErr = foodEstimateError({
      calories_low: input.calories_low,
      calories_high: input.calories_high,
      protein_low: input.protein_low,
      protein_high: input.protein_high,
    });
    if (rangeErr) return { status: "invalid", detail: rangeErr };
    const cl = input.calories_low as number;
    const ch = input.calories_high as number;
    const pl = input.protein_low as number;
    const ph = input.protein_high as number;
    // Price is kept only when explicitly written with a dollar sign in the message.
    const price =
      typeof input.price === "number" && Number.isFinite(input.price) && input.price > 0 && moneyTyped(input.price, ctx.text)
        ? Math.round(input.price * 100) / 100
        : null;
    const resolved: Resolved = {
      date, description: name, calories_low: cl, calories_high: ch, protein_low: pl, protein_high: ph, price,
    };
    const fields: [string, string][] = [
      ["Food", name],
      ["Calories", `${Math.round(cl)}–${Math.round(ch)} cal (est.)`],
      ["Protein", `${g(pl)}–${g(ph)} g (est.)`],
      ...(price != null ? [["Spending", `$${price.toFixed(2)}`] as [string, string]] : []),
      ["Date", fmtDay(date)],
    ];
    return { status: "ready", resolved, fields, warnings: [] };
  },
  fill(r, values) {
    const cal = Number(values.calories);
    const prot = Number(values.protein_g);
    if (values.calories === "" || values.calories == null || !Number.isFinite(cal) || cal < 0) return "Calories must be a number of 0 or more.";
    if (cal > LIMITS.foodEstimateMaxCalories) return `Calories can't exceed ${LIMITS.foodEstimateMaxCalories} cal.`;
    if (values.protein_g === "" || values.protein_g == null || !Number.isFinite(prot) || prot < 0) return "Protein must be a number of 0 or more.";
    if (prot > LIMITS.foodEstimateMaxProtein) return `Protein can't exceed ${LIMITS.foodEstimateMaxProtein} g.`;
    return { ...r, calories: Math.round(cal), protein_g: Math.round(prot * 10) / 10 };
  },
  async commit(r, db) {
    const attachSpending = async (saved: Extract<Commit, { status: "saved" }>, row: Record<string, unknown>) => {
      if (typeof r.price !== "number" || r.price <= 0) return saved;
      const catRes = await db.rpc("spend_category_for", { p_key: "food" });
      const category = !catRes.error && typeof catRes.data === "string" && catRes.data ? catRes.data : "Other";
      const s = await saveSpending(
        db,
        { date: r.date, amount: r.price, what: String(row.description), category, foodLogId: String(row.id) },
        "log_food_estimate",
      );
      if (s?.status === "saved" && s.row) {
        saved.also = [{
          label: `Spent $${num(s.row.amount).toFixed(2)}, ${String(s.row.what)} (${String(s.row.category)})`,
          actionId: s.action_id ?? null,
          view: spendView(s.row),
        }];
      } else {
        saved.also = [{ label: `Spending $${r.price.toFixed(2)} wasn't saved.`, actionId: null, notSaved: true }];
      }
      return saved;
    };

    // When the user overrides the estimate in Chat, save exact typed macros instead of an estimate range.
    if (r.calories != null && r.protein_g != null) {
      const cal = Number(r.calories), prot = Number(r.protein_g);
      if (!Number.isFinite(cal) || !Number.isFinite(prot) || cal < 0 || prot < 0 || cal > LIMITS.foodEstimateMaxCalories || prot > LIMITS.foodEstimateMaxProtein) {
        return { status: "failed", detail: "Invalid calories or protein." };
      }
      const out = await saveTypedFood(db, { date: r.date, description: r.description, calories: Math.round(cal), protein_g: prot, carbs_g: r.carbs_g, fat_g: r.fat_g }, "log_food_estimate");
      if (out?.status !== "saved" || !out.row) return { status: "failed" };
      const row = out.row;
      return attachSpending({
        status: "saved",
        label: `${String(row.description)}: ${num(row.calories)} cal, ${g(row.protein_g)} g protein`,
        actionId: out.action_id ?? null,
        view: foodView(row, r.date, `${num(row.calories)} cal · ${g(row.protein_g)} g protein`),
      }, row);
    }

    if (foodEstimateError({
      calories_low: r.calories_low, calories_high: r.calories_high,
      protein_low: r.protein_low, protein_high: r.protein_high,
    })) {
      return { status: "failed", detail: "Invalid estimate range." };
    }
    const out = await saveFoodEstimate(
      db,
      {
        date: r.date, description: r.description,
        calories_low: r.calories_low, calories_high: r.calories_high,
        protein_low: r.protein_low, protein_high: r.protein_high, carbs_g: r.carbs_g, fat_g: r.fat_g,
      },
      "log_food_estimate",
    );
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const row = out.row;
    const cl = Number(r.calories_low), ch = Number(r.calories_high);
    const pl = Number(r.protein_low), ph = Number(r.protein_high);
    const cal = row.calories != null ? num(row.calories) : Math.round((cl + ch) / 2);
    const prot = row.protein_g != null ? num(row.protein_g) : Math.round(((pl + ph) / 2) * 10) / 10;
    return attachSpending({
      status: "saved",
      label: `${String(row.description)} (est.): ${cal} cal (${Math.round(cl)}–${Math.round(ch)}), ${g(prot)} g protein (${g(pl)}–${g(ph)})`,
      actionId: out.action_id ?? null,
      view: {
        ...foodView(row, r.date, `~${cal} cal (${Math.round(cl)}–${Math.round(ch)}) · ~${g(prot)} g protein (${g(pl)}–${g(ph)})`),
        estimate: true,
      },
    }, row);
  },
};

const logLeetcode: ToolDef = {
  name: "log_leetcode",
  display: "LeetCode",
  definition: {
    name: "log_leetcode",
    description:
      "A LeetCode problem the owner attempted, e.g. 'Koko eating bananas 10 minutes', 'did coin change, failed'. " +
      "Leave fields null when the owner didn't say them.",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["title", "time_text", "hints", "result", "redo", "notes", "difficulty", "topic", "days_ago", "confidence"],
      properties: {
        title: { type: ["string", "null"], description: "Problem name as the owner wrote it. Null if they didn't name one." },
        time_text: { type: ["string", "null"], description: "The time exactly as written, e.g. '10:00', '25 minutes'. Null if none." },
        hints: { anyOf: [{ type: "string", enum: ["none", "small", "multiple"] }, { type: "null" }], description: "'no hints' = none; one or two small hints = small; a few or more = multiple." },
        result: {
          anyOf: [{ type: "string", enum: ["solved", "optimal", "suboptimal", "failed"] }, { type: "null" }],
          description: "Only from the owner's words: solved/completed/done/got it = solved; optimal only if they say optimal; " +
            "unoptimal/not optimal = suboptimal; failed/gave up/looked at the answer = failed.",
        },
        redo: { type: ["boolean", "null"], description: "True only if the owner says to redo it or put it in the redo queue." },
        notes: { type: ["string", "null"], description: "Any remark beyond the facts above, copied exactly from the message. Null if none." },
        difficulty: { anyOf: [{ type: "string", enum: ["easy", "medium", "hard"] }, { type: "null" }], description: "Only used if the problem isn't in the catalog." },
        topic: { type: ["string", "null"], description: "Only used if the problem isn't in the catalog." },
        days_ago: daysAgo,
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const title = String(input.title ?? "").trim();
    const timeText = verbatim(input.time_text, ctx.text);
    const minutes = parseMinutes(timeText);
    const date = dateFor(input, ctx.today);
    // Not a strict tool, so enum values are checked here; anything else counts as not said.
    const oneOf = (v: unknown, allowed: string[]) => (typeof v === "string" && allowed.includes(v) ? v : null);
    const base = {
      date, minutes,
      hints: oneOf(input.hints, ["none", "small", "multiple"]),
      result: oneOf(input.result, ["solved", "optimal", "suboptimal", "failed"]),
      redo: input.redo === true,
      notes: verbatim(input.notes, ctx.text),
      difficulty: oneOf(input.difficulty, ["easy", "medium", "hard"]),
      topic: typeof input.topic === "string" && input.topic.trim() ? input.topic.trim() : null,
    };
    // No name ("leetcode problem"): ask for it rather than fail.
    if (!title) return { status: "missing", resolved: { ...base, title: null }, title: "LeetCode", missing: [{ name: "title", label: "Problem", type: "text" }] };
    const { data: hits } = await ctx.db.rpc("lc_lookup", { p_title: title });
    const fieldsFor = (t: string, d: string | null): [string, string][] => {
      const f: [string, string][] = [["Problem", t]];
      if (d) f.push(["Level", d]);
      if (minutes != null) f.push(["Minutes", g(minutes)]);
      if (base.result) f.push(["Result", base.result]);
      if (base.hints) f.push(["Hints", base.hints]);
      return f;
    };
    if (hits && hits.length > 1) {
      return { status: "ambiguous", options: hits.slice(0, 3).map((h) => ({ resolved: { ...base, title: h.title }, fields: fieldsFor(h.title, h.difficulty) })) };
    }
    let known: { title: string; difficulty: string | null } | undefined = hits?.[0];
    if (!known) {
      // Not an exact title or alias: match by words ("encode decode string" -> Encode and Decode Strings).
      const { data: catalog } = await ctx.db.from("lc_catalog").select("title, aliases, difficulty");
      const m = matchTitle(title, catalog ?? []);
      if (m.kind === "match") known = m.entry;
      if (m.kind === "options") {
        // Close but not certain: the owner picks. Picking a catalog problem saves their wording as an alias;
        // the last option keeps the name exactly as typed.
        const said = verbatim(input.title, ctx.text)?.trim() ?? title;
        return {
          status: "ambiguous",
          title: "Did you mean…",
          options: [
            ...m.entries.slice(0, 2).map((e) => ({ resolved: { ...base, title: e.title, alias: said } as Resolved, fields: fieldsFor(e.title, e.difficulty) })),
            { resolved: { ...base, title }, fields: [["Problem", `${title} (as typed)`], ...fieldsFor(title, base.difficulty).slice(1)] as [string, string][] },
          ],
        };
      }
    }
    return {
      status: "ready",
      resolved: { ...base, title: known?.title ?? title },
      fields: fieldsFor(known?.title ?? title, known?.difficulty ?? base.difficulty),
      warnings: leetcodeWarnings(minutes),
    };
  },
  fill(r, values) {
    const t = String(values.title ?? "").trim();
    return t ? { ...r, title: t } : "Problem is required.";
  },
  async commit(r, db) {
    const out = await saveLeetcode(db, {
      date: r.date, title: r.title, minutes: r.minutes, hints: r.hints, result: r.result, redo: r.redo,
      notes: r.notes, difficulty: r.difficulty, topic: r.topic,
    }, "log_leetcode");
    if (out?.status !== "saved" || !out.row) return { status: "failed", detail: out?.status === "ambiguous" ? "That name matches more than one problem." : undefined };
    const row = out.row;
    const bits = [row.difficulty, row.minutes != null ? `${g(row.minutes)} min` : null, row.result].filter(Boolean);
    const saved: Commit = {
      status: "saved", label: `LeetCode: ${row.title}${bits.length ? ` (${bits.join(", ")})` : ""}`, actionId: out.action_id ?? null,
      view: { title: "LeetCode saved", value: String(row.title), ...(bits.length ? { detail: bits.join(" · ") } : {}) },
    };
    // Picked from "Did you mean": remember the owner's wording for that problem.
    if (typeof r.alias === "string" && r.alias && row.catalog_id) {
      const added = await rpc(db, "lc_add_alias", { p_title: row.title, p_alias: r.alias });
      if (added?.status === "saved") saved.also = [{ label: `"${r.alias}" will match ${row.title} next time`, actionId: null }];
    }
    return saved;
  },
};

// "content idea: ...", "talos: ..." labels. Everything after is saved byte for byte. The separator
// is required, so a message that only starts with the word keeps it.
const NOTE_PREFIX = /^\s*(?:content ideas?|content|add to talos|talos improvements?|talos idea|talos)\s*[:\-–—]\s*/i;

/** What a journal entry's receipt calls its journal. */
const JOURNAL_NAMES: Record<string, string> = { journal: "Work journal", personal: "Personal journal", uncategorized: "Uncategorized" };

const addNote: ToolDef = {
  name: "add_note",
  display: "Note",
  definition: {
    name: "add_note",
    description:
      "A content idea or an idea for this app (Talos), e.g. 'content idea: day in the life', 'add to talos: a watch tab'. " +
      "Never a journal or diary entry: those aren't yours to file. " +
      "Copy the note's words exactly; don't rewrite, shorten or fix them.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["kind", "text", "confidence"],
      properties: {
        kind: { type: "string", enum: ["content", "talos"], description: "content = an idea for content to make; talos = an idea, fix or feature for this app (Talos)." },
        text: { type: ["string", "null"], description: "The note's words copied exactly from the message, without a 'content idea:' label. Null if the whole message is the note." },
        confidence,
      },
    },
  },
  // Content and Talos ideas only. Journal entries are routed by code before any model call
  // (lib/agent/journalRoute.ts) and committed straight from there, so a model's reading that
  // names a journal is refused here.
  async check(input, ctx): Promise<Check> {
    if (input.kind !== "content" && input.kind !== "talos") return { status: "invalid", detail: JOURNAL_HINT };
    const kind = input.kind;
    // The owner's own words: the model's span if it appears verbatim in the message
    // (needed when the note shares a message with other items), else the whole
    // message minus a leading label.
    const span = verbatim(input.text, ctx.text);
    const m = ctx.text.match(NOTE_PREFIX);
    const body = span ?? (m ? ctx.text.slice(m[0].length) : ctx.text);
    if (!body.trim()) return { status: "invalid", detail: "The note is empty." };
    return {
      status: "ready",
      resolved: { kind, date: ctx.today, body },
      fields: [["Kind", kind === "talos" ? "Talos improvement" : "Content idea"], ["Text", body]],
      warnings: [],
    };
  },
  async commit(r, db) {
    const journalId = typeof r.journal_id === "string" ? r.journal_id : null;
    // saveNote seals a journal entry for an account with private journals on.
    const out = await saveNote(db, { kind: r.kind, date: r.date, body: r.body, journalId }, "add_note");
    if (out?.status !== "saved") return { status: "failed" };
    const kind = String(r.kind);
    if (PRIVATE_KINDS.includes(kind)) {
      // Names where it went and the day, never the words, for every account.
      const label = kind === "custom" && typeof r.journal_name === "string" ? r.journal_name : JOURNAL_NAMES[kind] ?? "Journal";
      const date = String(out.row?.logical_date ?? r.date);
      const actionId = out.action_id ?? null;
      return {
        status: "saved",
        label: journalReceiptLabel(label, date),
        actionId,
        journal: {
          status: "saved", destination: { key: kind === "custom" ? journalId ?? "custom" : kind, label }, date, actionId,
          noteId: out.row?.id != null ? String(out.row.id) : null,
        },
      };
    }
    const body = String(r.body);
    return { status: "saved", label: `${kind === "talos" ? "Talos improvement" : "Content idea"}: ${body.length > 60 ? `${body.slice(0, 60)}…` : body}`, actionId: out.action_id ?? null };
  },
};

// ---- Food library --------------------------------------------------------------------

type MealRow = Database["public"]["Tables"]["saved_meals"]["Row"];
type FoodRow = Database["public"]["Tables"]["foods"]["Row"];
type MealItemOut = { food_id: string; servings: number };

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

const saveMeal: ToolDef = {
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

/** Only reachable from a confirm card ("Change Flatbread pizza?"). */
const updateMeal: ToolDef = {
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

const perText = (amount: unknown, unit: unknown) => (num(amount) === 1 ? `per ${unit}` : `per ${g(amount)} ${unit}`);

const saveFood: ToolDef = {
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

/** Only reachable from the confirm card above. */
const applyFoodUpdate: ToolDef = {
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

// ---- Job search ----------------------------------------------------------------------

// Only these columns: chat never reads an application's job description (see appsFor).
export type AppRow = Pick<Database["public"]["Tables"]["applications"]["Row"], "id" | "company" | "position" | "applied_date" | "status" | "resume_name" | "created_at" | "deleted_at">;
const appFields = (a: Pick<AppRow, "position" | "applied_date" | "status">): [string, string][] => [
  ["Position", a.position], ["Applied", fmtDay(a.applied_date)], ["Status", a.status],
];

/**
 * A company's live applications, newest applied first: the company matched by name,
 * ignoring case. Shared with the Claude connector (lib/connector/recruiting.ts), which
 * needs the read error as well. Named columns: chat never reads job descriptions.
 */
export function companyApps(db: Db, company: string) {
  return db.from("applications").select("id, company, position, applied_date, status, resume_name, created_at, deleted_at")
    .is("deleted_at", null).ilike("company", company.trim())
    .order("applied_date", { ascending: false });
}

async function appsFor(db: Db, company: string) {
  const { data } = await companyApps(db, company);
  return data ?? [];
}

// ---- Shared job-search writes ----------------------------------------------------------
// The database calls chat's application, callback and LeetCode tools make, shared with the
// Claude connector (lib/connector/recruiting.ts, leetcode.ts). `tool` is what the actions
// log records as the writer ("add_application" for chat, "mcp:add_application" for the connector).

export type ApplicationWrite = { company: Json; position: Json; applied_date: Json; status: Json };

/** save_application: a new application row. */
export const saveApplication = (db: Db, a: ApplicationWrite, tool: string) =>
  rpc(db, "save_application", {
    p_company: a.company, p_position: a.position, p_applied_date: a.applied_date, p_status: a.status, p_tool: tool,
  });

/** apply_application_reminder: checks a "to apply" entry off by recording its application. not_found when it closed meanwhile. */
export const applyReminder = (db: Db, a: { id: Json; date: Json }, tool: string) =>
  rpc(db, "apply_application_reminder", { p_id: a.id, p_date: a.date, p_tool: tool });

/**
 * update_application: replaces an application's fields, logged as an edit. The resume name is
 * no longer collected, but the function overwrites it, so callers pass the row's current one.
 */
export const writeApplicationUpdate = (db: Db, a: ApplicationWrite & { id: Json; resume_name: Json }, tool: string) =>
  rpc(db, "update_application", {
    p_id: a.id, p_company: a.company, p_position: a.position, p_applied_date: a.applied_date, p_status: a.status,
    p_resume_name: a.resume_name ?? null, p_tool: tool,
  });

/** log_callback: an OA, interview or recruiter call. Its result says whether the company has an application. */
export const saveCallback = (
  db: Db, a: { date: Json; company: Json; kind: Json; score: Json; outcome: Json; debrief: Json }, tool: string,
) =>
  rpc(db, "log_callback", {
    p_date: a.date, p_company: a.company, p_kind: a.kind, p_score: a.score, p_outcome: a.outcome, p_debrief: a.debrief, p_tool: tool,
  }) as Promise<(RpcOut & { has_application?: boolean }) | null>;

/** log_leetcode: one attempt, resolved against the catalog by the database (ambiguous when the name matches several). */
export const saveLeetcode = (
  db: Db,
  a: { date: Json; title: Json; minutes: Json; hints: Json; result: Json; redo: Json; notes: Json; difficulty: Json; topic: Json },
  tool: string,
) =>
  rpc(db, "log_leetcode", {
    p_date: a.date, p_title: a.title, p_minutes: a.minutes, p_hints: a.hints, p_result: a.result, p_redo: a.redo,
    p_notes: a.notes, p_difficulty: a.difficulty, p_topic: a.topic, p_inferred: true, p_tool: tool,
  });

export const roleWords = (s: string) => s.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w && !["the", "one", "role", "position", "job", "for", "at"].includes(w));

/**
 * Which of a company's applications the owner means. A named role keeps the ones whose
 * position has every word of it (by prefix: "ml" ~ "ML Engineer", "swe" ~ "SWE Intern");
 * a status change prefers ones not already in that status. Never narrows to nothing.
 */
/** True when a position has every word of the named role, by prefix ("ml" ~ "ML Engineer"). A role with no words matches everything. */
export function roleMatches(position: string, which: string): boolean {
  const pos = roleWords(position);
  return roleWords(which).every((w) => pos.some((p) => p.startsWith(w) || w.startsWith(p)));
}

/** True when a position is exactly the named role, word for word (filler like "role" and "the" aside). */
export function sameRole(position: string, which: string): boolean {
  return roleWords(position).join(" ") === roleWords(which).join(" ");
}

export function narrowApps<T extends Pick<AppRow, "position" | "status">>(apps: T[], which: string | null, status: string | null): T[] {
  let out = apps;
  const words = which ? roleWords(which) : [];
  if (words.length) {
    const hit = out.filter((a) => roleMatches(a.position, which!));
    // "SWE" means the SWE application over "SWE II, AI/ML" when both exist.
    const exact = hit.filter((a) => sameRole(a.position, which!));
    if (exact.length) out = exact;
    else if (hit.length) out = hit;
  }
  if (status && out.length > 1) {
    const open = out.filter((a) => a.status !== status);
    if (open.length) out = open;
  }
  return out;
}

/** The fields a new application still needs, asked for rather than defaulted. */
function missingAppFields(r: Resolved, statuses: string[] = []): MissingField[] {
  const m: MissingField[] = [];
  if (!r.position) m.push({ name: "position", label: "Role", type: "text" });
  if (!r.applied_date) m.push({ name: "applied_date", label: "Date applied", type: "date" });
  if (!r.status) m.push({ name: "status", label: "Status", type: "select", options: statuses });
  return m;
}

/**
 * The capture contract's check (normalizeCapture) on what Chat would save: the same
 * "Organization is required." / 300-character rules as every other path. A role not given yet
 * is checked when it's filled in.
 */
function captureError(company: string, role: string | null): string | null {
  const n = normalizeCapture({ employer: company, role: role ?? "-" }, "chat");
  return n.ok ? null : n.error;
}

const nameList = (ms: { company: string; position: string }[]) => ms.map((m) => `${m.company} · ${m.position}`).join("; ");

/**
 * Contract §3 for a new application: the same employer and role already in Applications is a
 * warning the owner taps through, never a merge. A to-apply match isn't one: it's the entry the
 * save checks off. A failed read asks too, so it never saves as if there were no duplicate.
 */
async function applicationDuplicateWarnings(db: Db, employer: string, role: string): Promise<string[]> {
  const found = await readCaptureDuplicates(db, { employer, role, url: "" });
  if (!found) return ["Couldn't check Applications for a duplicate. Save anyway?"];
  const apps = found.filter((m) => m.kind === "application");
  return apps.length ? [`You may already have this one in Applications: ${nameList(apps)}. Save another?`] : [];
}

/** The same for a to-apply entry: one already on the list is the question. */
async function toApplyDuplicateWarnings(db: Db, employer: string, role: string): Promise<string[]> {
  const found = await readCaptureDuplicates(db, { employer, role, url: "" });
  if (!found) return ["Couldn't check your to-apply list for a duplicate. Save anyway?"];
  const open = found.filter((m) => m.kind === "reminder");
  return open.length ? [`Already on your to-apply list: ${nameList(open)}.`] : [];
}

const addApplication: ToolDef = {
  name: "add_application",
  display: "Application",
  definition: {
    name: "add_application",
    description:
      "A job application already sent, in the past tense: 'applied to City Hospital for the night nurse role today', 'just applied at Ramp'. Fill only what the owner said; code asks for the rest. " +
      "'Apply to X' (not yet applied) is plan_application. " +
      "Not for status changes on an existing application, and not for OAs or interviews.",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["company", "position", "applied_days_ago", "status", "confidence"],
      properties: {
        company: { type: "string" },
        position: { type: ["string", "null"], description: "Role as the owner wrote it. Null if not said." },
        applied_days_ago: { type: ["integer", "null"], description: "0 if the owner said today, 1 for yesterday, and so on. Null if they didn't say when." },
        status: { type: ["string", "null"], description: "Only if the owner said one. Null otherwise." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const company = String(input.company ?? "").trim();
    if (!company) return { status: "invalid", detail: "No company named." };
    const role = typeof input.position === "string" && input.position.trim() ? input.position.trim() : null;
    const bad = captureError(company, role);
    if (bad) return { status: "invalid", detail: bad };
    const days = input.applied_days_ago;
    const statuses = ctx.statuses ?? DEFAULT_STATUS_ROWS;
    const resolved: Resolved = {
      company,
      // A role not named is asked for on the card (no profession is assumed); a status not named is Applied.
      position: role,
      // No day named means today; "yesterday", "3 days ago" etc. come through as applied_days_ago.
      applied_date: typeof days === "number" && Number.isInteger(days) && days >= 0 && days <= 365 ? addDays(ctx.today, -days) : ctx.today,
      // A status that isn't one of the owner's is asked for, from their list.
      status: typeof input.status === "string" && input.status.trim() ? statusOf(input.status, statuses) : appliedStatus(statuses),
      // Their name for Applied: only an application recorded as applied checks a "to apply" entry off.
      applied_status: appliedStatus(statuses),
    };
    // Applying to something on the "to apply" list checks that reminder off instead of adding a
    // second row. Looked up as soon as the position is known; used only if the status is Applied
    // (which may still be filled in on the missing-fields card).
    if (resolved.position) resolved.reminder_id = (await reminderFor(ctx.db, company, String(resolved.position)))?.id ?? null;
    const missing = missingAppFields(resolved, liveNames(statuses));
    if (missing.length) return { status: "missing", resolved, title: `Application: ${company}`, missing };
    const fields: [string, string][] = [["Company", company], ...appFields(resolved as unknown as AppRow)];
    if (resolved.reminder_id && resolved.status === resolved.applied_status) fields.push(["Reminder", "checked off"]);
    return { status: "ready", resolved, fields, warnings: await applicationDuplicateWarnings(ctx.db, company, String(resolved.position)) };
  },
  fill(r, values) {
    const out = { ...r };
    for (const k of ["position", "applied_date", "status"] as const) {
      if (out[k]) continue;
      const v = String(values[k] ?? "").trim();
      if (!v) return "Fill in role, date and status.";
      if (k === "applied_date" && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return "Date must be a date.";
      out[k] = v;
    }
    return captureError(String(out.company ?? ""), String(out.position)) ?? out;
  },
  async commit(r, db) {
    if (missingAppFields(r).some((m) => !m.optional)) return { status: "failed", detail: "Role, date and status are required." };
    const bad = captureError(String(r.company ?? ""), String(r.position));
    if (bad) return { status: "failed", detail: bad };
    // A card made before statuses were the owner's has no applied_status: Applied, as then.
    if (typeof r.reminder_id === "string" && r.status === (r.applied_status ?? "Applied")) {
      const done = await applyReminder(db, { id: r.reminder_id, date: r.applied_date }, "add_application");
      if (done?.status === "saved" && done.row) {
        const row = done.row;
        return { status: "saved", label: `Application: ${row.company}, ${row.position} (${row.status}, ${fmtDay(String(row.applied_date))})`, actionId: done.action_id ?? null, view: applicationView(row) };
      }
      // The reminder was closed meanwhile: fall through and record it normally.
    }
    const out = await saveApplication(db, {
      company: r.company, position: r.position, applied_date: r.applied_date, status: r.status,
    }, "add_application");
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const row = out.row;
    return { status: "saved", label: `Application: ${row.company}, ${row.position} (${row.status}, ${fmtDay(String(row.applied_date))})`, actionId: out.action_id ?? null, view: applicationView(row) };
  },
};

/** The open "to apply" entry for a company and role (both by name, ignoring case), if any. */
export async function reminderFor(db: Db, company: string, position: string) {
  const { data } = await db.from("open_application_reminders").select("id, company, position").ilike("company", company.trim()).ilike("position", position.trim());
  return data?.[0] ?? null;
}

const planApplication: ToolDef = {
  name: "plan_application",
  display: "To apply",
  definition: {
    name: "plan_application",
    description:
      "A job the owner wants to apply to but hasn't yet: 'apply to Ramp for the analyst role', 'need to apply to Lincoln High for the teaching job', " +
      "'remind me to apply to Figma', 'saw a posting for a pharmacist at Walgreens, apply later'. Not add_reminder. Not for applications already sent ('applied to', that's add_application).",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["company", "position", "confidence"],
      properties: {
        company: { type: "string" },
        position: { type: ["string", "null"], description: "Role as the owner wrote it. Null if not said." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const company = String(input.company ?? "").trim();
    if (!company) return { status: "invalid", detail: "No company named." };
    const position = typeof input.position === "string" && input.position.trim() ? input.position.trim() : null;
    const bad = captureError(company, position);
    if (bad) return { status: "invalid", detail: bad };
    const resolved: Resolved = { company, position, date: ctx.today };
    // A role not named is asked for: no profession is assumed.
    if (!position) return { status: "missing", resolved, title: `Reminder: apply to ${company}`, missing: [{ name: "position", label: "Role", type: "text" }] };
    // Applying to the same role again is normal, so a past application is a field, not a warning.
    const applied = (await appsFor(ctx.db, company)).filter((a) => a.position.toLowerCase() === position.toLowerCase());
    const fields: [string, string][] = [["Apply to", company], ["Role", position]];
    if (applied.length) fields.push(["Last applied", fmtDay(applied[0].applied_date)]);
    return { status: "ready", resolved, fields, warnings: await toApplyDuplicateWarnings(ctx.db, company, position) };
  },
  fill(r, values) {
    const v = String(values.position ?? "").trim();
    if (!v) return "Role is required.";
    return captureError(String(r.company ?? ""), v) ?? { ...r, position: v };
  },
  async commit(r, db) {
    const bad = captureError(String(r.company ?? ""), String(r.position ?? ""));
    if (bad) return { status: "failed", detail: bad };
    const out = await saveApplicationReminder(db, { company: r.company, position: r.position, date: r.date }, "plan_application");
    if (out?.status === "conflict") return { status: "failed", detail: `${r.company} ${r.position} is already on your list.` };
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    return { status: "saved", label: `To apply: ${out.row.company}, ${out.row.position}`, actionId: out.action_id ?? null };
  },
};

const updateApplication: ToolDef = {
  name: "update_application",
  display: "Application update",
  definition: {
    name: "update_application",
    description:
      "A change to an existing application, usually its status, e.g. 'Roblox rejected', 'Stripe moved to OA stage'. " +
      "Not for new applications, and not for logging an OA or interview itself.",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["company", "which", "status", "position", "confidence"],
      properties: {
        company: { type: "string" },
        which: {
          type: ["string", "null"],
          description: "Which of the company's applications, when the owner names its role or team, e.g. 'Google ML rejected' -> 'ML'. Null if not said.",
        },
        status: { type: ["string", "null"], description: "New status, in the owner's word (e.g. 'rejected'). Null if unchanged." },
        position: { type: ["string", "null"], description: "New position, only if the owner is changing it. Null otherwise." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const company = String(input.company ?? "").trim();
    const apps = company ? await appsFor(ctx.db, company) : [];
    if (!apps.length) return { status: "invalid", detail: `No application for ${company || "that company"}.` };
    const statuses = ctx.statuses ?? DEFAULT_STATUS_ROWS;
    const status = statusOf(input.status, statuses);
    if (input.status != null && String(input.status).trim() && !status) {
      return { status: "invalid", detail: `"${String(input.status).trim()}" isn't one of your statuses (${liveNames(statuses).join(", ")}). Add it in Applications first.` };
    }
    const position = typeof input.position === "string" && input.position.trim() ? input.position.trim() : null;
    if (!status && !position) return { status: "invalid", detail: "Nothing to change." };
    const toOption = (a: AppRow) => ({
      resolved: {
        id: a.id, company: a.company, applied_date: a.applied_date,
        position: position ?? a.position, status: status ?? a.status, resume_name: a.resume_name,
        before: { position: a.position, status: a.status },
      } as Resolved,
      fields: [["Company", a.company], ...appFields(a), ...(status ? [["New status", status] as [string, string]] : [])] as [string, string][],
    });
    // Several applications at one company (e.g. Google): narrow by the role the owner named, then
    // by status (a "rejected" goes to one that isn't rejected yet). Still several: the owner picks.
    const candidates = narrowApps(apps, verbatim(input.which, ctx.text), status);
    if (candidates.length > 1) return { status: "ambiguous", options: candidates.slice(0, 3).map(toOption) };
    return { status: "ready", ...toOption(candidates[0]), warnings: [] };
  },
  async commit(r) {
    const b = r.before as { position: string; status: string };
    const changes: Change[] = [];
    if (r.status !== b.status) changes.push({ field: "Status", from: b.status, to: String(r.status) });
    if (r.position !== b.position) changes.push({ field: "Position", from: b.position, to: String(r.position) });
    if (!changes.length) return { status: "failed", detail: "Nothing changes." };
    // Edits are always confirmed, whatever the confidence.
    return { status: "confirm", title: `Update ${r.company} application?`, changes, tool: "apply_application_update", resolved: r };
  },
};

/** Only reachable from the confirm card above. */
const applyApplicationUpdate: ToolDef = {
  name: "apply_application_update",
  display: "Application update",
  async commit(r, db) {
    const out = await writeApplicationUpdate(db, {
      id: r.id, company: r.company, position: r.position, applied_date: r.applied_date, status: r.status, resume_name: r.resume_name,
    }, "update_application");
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    return {
      status: "saved", label: `${out.row.company} application: ${out.row.status}`, actionId: out.action_id ?? null,
      view: { title: "Application updated", value: `${out.row.company} — ${out.row.position}`, detail: `Status: ${out.row.status}`, ...(out.row.id != null ? { recordId: String(out.row.id) } : {}) },
    };
  },
};

const logCallback: ToolDef = {
  name: "log_callback",
  display: "Callback",
  definition: {
    name: "log_callback",
    description:
      "An OA, interview or recruiter call with a company, e.g. 'TikTok OA 508/600', 'Stripe onsite went okay'. " +
      "Any reflection on how it went is the debrief: copy it exactly, never rewrite, shorten or soften it. " +
      "Not for application status changes ('Roblox rejected').",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["company", "kind", "score", "outcome", "debrief", "days_ago", "confidence"],
      properties: {
        company: { type: "string" },
        kind: { type: "string", enum: ["OA", "Interview", "Recruiter"], description: "OA = online assessment (CodeSignal, HackerRank). Recruiter = recruiter call." },
        score: { anyOf: [{ type: "string" }, { type: "null" }], description: "Score exactly as written, e.g. '508/600'. Null if none." },
        outcome: { anyOf: [{ type: "string" }, { type: "null" }], description: "Only if the owner states one (e.g. 'rejected', 'moved on'). Null otherwise." },
        debrief: { anyOf: [{ type: "string" }, { type: "null" }], description: "The owner's own words about how it went, copied exactly. Null if none." },
        days_ago: daysAgo,
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const company = String(input.company ?? "").trim();
    if (!company) return { status: "invalid", detail: "No company named." };
    const kind = ["OA", "Interview", "Recruiter"].includes(String(input.kind)) ? String(input.kind) : "Interview";
    // The debrief is the owner's own words: the model's span if it's verbatim, else the
    // whole message, so nothing they wrote is ever reworded or lost.
    const debrief = input.debrief == null ? null : (verbatim(input.debrief, ctx.text) ?? ctx.text);
    const outcome = typeof input.outcome === "string" && input.outcome.trim() ? input.outcome.trim() : null;
    const date = dateFor(input, ctx.today);
    const resolved: Resolved = { date, company, kind, score: verbatim(input.score, ctx.text), outcome, debrief };
    const fields: [string, string][] = [["Company", company], ["Type", kind], ["Date", fmtDay(date)]];
    if (resolved.score) fields.push(["Score", String(resolved.score)]);
    if (outcome) fields.push(["Outcome", outcome]);
    return { status: "ready", resolved, fields, warnings: [] };
  },
  async commit(r, db) {
    const out = await saveCallback(db, {
      date: r.date, company: r.company, kind: r.kind, score: r.score, outcome: r.outcome, debrief: r.debrief,
    }, "log_callback");
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const row = out.row;
    const saved: Commit = {
      status: "saved",
      label: `${row.company} ${row.kind}${row.score ? ` ${row.score}` : ""}, ${fmtDay(String(row.logical_date))}`,
      actionId: out.action_id ?? null,
      view: { title: "Callback saved", value: `${row.company} ${row.kind}`, detail: [row.score, fmtDay(String(row.logical_date))].filter(Boolean).join(" · ") },
    };
    // No application for this company: offer to add one. Nothing is created automatically.
    if ((out as { has_application?: boolean }).has_application === false) {
      const draft: Resolved = { company: String(row.company), position: null, applied_date: null, status: null };
      saved.offer = { tool: "add_application", resolved: draft, title: `No application for ${row.company} yet. Add one?`, missing: missingAppFields(draft) };
    }
    return saved;
  },
};

// ---- General reminders -----------------------------------------------------------------

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "YYYY-MM-DD" when that day exists (no Feb 30), else null. */
function realDate(y: number, mo: number, d: number): string | null {
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** `n` calendar months on, clamped to the month's last day (Jan 31 + 1 month = Feb 28). */
function addMonths(s: string, n: number): string {
  const [y, mo, d] = s.split("-").map(Number);
  const first = new Date(y, mo - 1 + n, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return realDate(first.getFullYear(), first.getMonth() + 1, Math.min(d, last))!;
}

/**
 * A due date from the owner's own words, worked out by code (the model never computes
 * dates): "today", "tomorrow", "in 3 days", "friday" (the next one), "11/1", "Nov 1".
 * Anything else is null, never a guess.
 */
export function dueFrom(text: string | null, today: string): string | null {
  const t = (text ?? "").trim().toLowerCase();
  if (!t) return null;
  if (/\btoday\b|\btonight\b/.test(t)) return today;
  if (/\btomorrow\b/.test(t)) return addDays(today, 1);
  let m = t.match(/\bin\s+(\d+)\s+days?\b/);
  if (m) return addDays(today, Number(m[1]));
  m = t.match(/\bin\s+(\d+)\s+weeks?\b/);
  if (m) return addDays(today, 7 * Number(m[1]));
  // Far-off dates, for long-term reminders: "in 6 months", "in 2 years", "2027-03-01",
  // "3/1/2027", "Mar 1, 2027", "March 2027" (the 1st). A day that doesn't exist is null.
  m = t.match(/\bin\s+(\d+)\s+(months?|years?)\b/);
  if (m) return addMonths(today, Number(m[1]) * (m[2].startsWith("y") ? 12 : 1));
  m = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) return realDate(Number(m[1]), Number(m[2]), Number(m[3]));
  m = t.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/);
  if (m) return realDate(Number(m[3].length === 2 ? `20${m[3]}` : m[3]), Number(m[1]), Number(m[2]));
  m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/);
  if (m) return realDate(Number(m[3]), MONTH_NAMES.indexOf(m[1]) + 1, Number(m[2]));
  m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(\d{4})\b/);
  if (m) return realDate(Number(m[2]), MONTH_NAMES.indexOf(m[1]) + 1, 1);
  const wd = WEEKDAYS.findIndex((d) => new RegExp(`\\b${d.slice(0, 3)}(${d.slice(3)})?\\b`).test(t));
  if (wd >= 0) {
    const now = new Date(`${today}T12:00:00`).getDay();
    return addDays(today, ((wd - now + 7) % 7) || 7);
  }
  const year = Number(today.slice(0, 4));
  const iso = (mo: number, d: number) => {
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const date = `${year}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    // A date already past this year means next year's.
    return date < today ? `${year + 1}${date.slice(4)}` : date;
  };
  m = t.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  if (m) return iso(Number(m[1]), Number(m[2]));
  m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/);
  if (m) return iso(MONTH_NAMES.indexOf(m[1]) + 1, Number(m[2]));
  return null;
}

// "remind me to ...", "reminder: ..." prefixes. Everything after is the owner's text.
const REMIND_PREFIX = /^\s*(?:remind\s+me\s+(?:to\s+)?|reminder\s*[:\-–—]?\s*|don'?t\s+forget\s+(?:to\s+)?)/i;

// ---- Lifts: a pasted Liftoff or Hevy export ------------------------------------------------

/**
 * A Liftoff or Hevy CSV pasted into chat (routed here by its header line, never by the model).
 * Code parses and checks every cell; any bad line stops the whole import and is named.
 * Always asks first, saying how many workouts it adds and how many it replaces.
 */
const importLiftoff: ToolDef = {
  name: "import_liftoff",
  display: "Lifts import",
  confirm: { title: "Import these workouts?", action: "Import" },
  async check(_input, ctx) {
    const parsed = parseWorkoutCsv(ctx.text);
    const { sets, errors } = parsed;
    if (errors.length) {
      const more = errors.length > 5 ? ` (and ${errors.length - 5} more)` : "";
      return { status: "invalid", detail: `Nothing was imported. ${errors.slice(0, 5).join(" ")}${more}` };
    }
    const starts = [...new Set(sets.map(sessionKey))];
    const { data: existing } = await ctx.db.from("workout_log").select("started").is("deleted_at", null).in("started", starts);
    const replaced = new Set((existing ?? []).map((e) => e.started)).size;
    const sum = workoutImportSummary(parsed, replaced, fmtDay);
    const fields: [string, string][] = [["Workouts", String(sum.workouts)], ["Sets", String(sets.length)], ["Dates", sum.dates]];
    if (replaced) fields.push(["Replaces", `${replaced} already imported`]);
    const summary = sum.text;
    return { status: "ready", resolved: { sets: sets as unknown as Json }, fields, warnings: [summary] };
  },
  async commit(r, db) {
    // Called directly (not through rpc()) so a database error comes back with its message.
    const { data, error } = await (db.rpc as unknown as (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>)(
      "import_liftoff", { p_sets: r.sets, p_tool: "import_liftoff" },
    );
    if (error) return { status: "failed", detail: `Nothing was imported: ${error.message}` };
    const out = data as (RpcOut & { sessions?: number; replaced?: number; sets?: number; detail?: string }) | null;
    if (out?.status !== "saved") return { status: "failed", detail: out?.detail };
    const n = Number(out.sessions ?? 0);
    return {
      status: "saved",
      label: `Lifts: ${n} ${n === 1 ? "workout" : "workouts"}, ${out.sets} sets${out.replaced ? ` (${out.replaced} replaced)` : ""}`,
      actionId: null,
    };
  },
};

const addReminder: ToolDef = {
  name: "add_reminder",
  display: "Reminder",
  definition: {
    name: "add_reminder",
    description:
      "Something the owner wants to be reminded of, e.g. 'remind me to call the landlord', 'renew passport by Nov 1'. " +
      "Never for job applications: 'apply to X' is plan_application and 'applied to X' is add_application. Not for logging something already done. " +
      "Not for a 'long term reminder' (add_long_term_reminder).",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["text", "due_text", "confidence"],
      properties: {
        text: { type: "string", description: "What to remember, copied exactly from the message, without 'remind me to' and without the due date." },
        due_text: { type: ["string", "null"], description: "The due date exactly as the owner wrote it ('tomorrow', 'friday', 'Nov 1'). Null if none." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    // The owner's own words: the model's span if it appears verbatim, else the message
    // minus a leading "remind me to".
    const m = ctx.text.match(REMIND_PREFIX);
    const body = verbatim(input.text, ctx.text) ?? (m ? ctx.text.slice(m[0].length) : ctx.text);
    if (!body.trim()) return { status: "invalid", detail: "The reminder is empty." };
    const dueText = verbatim(input.due_text, ctx.text);
    const due = dueFrom(dueText, ctx.today);
    const fields: [string, string][] = [["Reminder", body]];
    if (due) fields.push(["Due", fmtDay(due)]);
    else if (dueText) fields.push(["Due", `"${dueText}" (not read as a date)`]);
    return { status: "ready", resolved: { body, due, date: ctx.today }, fields, warnings: [] };
  },
  async commit(r, db) {
    const out = await saveReminder(db, { body: r.body, due: r.due, date: r.date }, "add_reminder");
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const body = String(out.row.body);
    const short = body.length > 60 ? `${body.slice(0, 60)}…` : body;
    return {
      status: "saved", label: `Reminder: ${short}${out.row.due_date ? `, due ${fmtDay(String(out.row.due_date))}` : ""}`, actionId: out.action_id ?? null,
      view: { title: "Reminder saved", value: body, ...(out.row.due_date ? { detail: `Due ${fmtDay(String(out.row.due_date))}` } : {}) },
    };
  },
};

// "add a long term reminder to ...", "long-term reminder: ...". Everything after is the owner's text.
export const LONG_TERM_PREFIX = /^\s*(?:(?:please\s+)?(?:add|set|make|create)\s+)?(?:an?\s+)?long[\s-]?term\s+reminders?\s*(?:to\s+|for\s+|[:\-–—]\s*)?/i;
/** The phrase that names the tool outright, anywhere in the message. */
export const LONG_TERM_NAMED = /\blong[\s-]?term\s+reminders?\b/i;

/** "Mar 3", or "Mar 3, 2028" when it's not this year: long-term dates can be years out. */
const fmtFar = (d: string, today: string) => (d.slice(0, 4) === today.slice(0, 4) ? fmtDay(d) : `${fmtDay(d)}, ${d.slice(0, 4)}`);

const addLongTermReminder: ToolDef = {
  name: "add_long_term_reminder",
  display: "Long-term reminder",
  definition: {
    name: "add_long_term_reminder",
    description:
      "A long-term reminder: something to remember months out, kept on its own tab until the day the owner wants it shown. " +
      "Always when the message says 'long term reminder' ('add a long term reminder to renew my passport, show it Feb 1, due Mar 15'). " +
      "show_text is when it should start showing up ('show it Feb 1', 'surface in 6 months', 'starting March 2027'); due_text is the deadline ('due', 'by').",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["text", "show_text", "due_text", "confidence"],
      properties: {
        text: { type: "string", description: "What to remember, copied exactly from the message, without 'add a long term reminder to' and without the dates." },
        show_text: { type: ["string", "null"], description: "When it should start showing, exactly as the owner wrote it ('Feb 1', 'in 6 months'). Null if not said." },
        due_text: { type: ["string", "null"], description: "The due date exactly as the owner wrote it. Null if none." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    // The owner's own words: the model's span if it appears verbatim, else the message
    // minus a leading "add a long term reminder to".
    const m = ctx.text.match(LONG_TERM_PREFIX);
    const body = verbatim(input.text, ctx.text) ?? (m ? ctx.text.slice(m[0].length) : ctx.text);
    if (!body.trim()) return { status: "invalid", detail: "The reminder is empty." };
    const showText = verbatim(input.show_text, ctx.text);
    const dueText = verbatim(input.due_text, ctx.text);
    const surface = dueFrom(showText, ctx.today);
    const due = dueFrom(dueText, ctx.today);
    if (dueText && !due) return { status: "invalid", detail: `Couldn't read the due date ("${dueText}"). Say a date, like "Mar 15, 2027".` };
    if (surface && due && surface > due) return { status: "invalid", detail: `It would show up (${fmtFar(surface, ctx.today)}) after it's due (${fmtFar(due, ctx.today)}).` };
    const resolved: Resolved = { body, surface, due, date: ctx.today };
    if (!surface) {
      return {
        status: "missing", resolved,
        title: `Long-term reminder: ${body.length > 40 ? `${body.slice(0, 40)}…` : body}`,
        missing: [{ name: "surface", label: showText ? `Show on TALOS from ("${showText}")` : "Show on TALOS from", type: "date" }],
      };
    }
    const fields: [string, string][] = [["Reminder", body], ["Shows on TALOS", fmtFar(surface, ctx.today)]];
    if (due) fields.push(["Due", fmtFar(due, ctx.today)]);
    return { status: "ready", resolved, fields, warnings: [] };
  },
  fill(r, values) {
    const v = String(values.surface ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return "Pick the day it should show up on TALOS.";
    if (r.due && v > String(r.due)) return "It should show up on or before the due date.";
    return { ...r, surface: v };
  },
  async commit(r, db) {
    const out = await saveReminder(db, { body: r.body, due: r.due, date: r.date, surface: r.surface }, "add_long_term_reminder");
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const body = String(out.row.body);
    const short = body.length > 60 ? `${body.slice(0, 60)}…` : body;
    return { status: "saved", label: `Long-term reminder: ${short}, shows ${fmtFar(String(r.surface), String(r.date))}`, actionId: out.action_id ?? null };
  },
};

// ---- Google Calendar -------------------------------------------------------------------

/**
 * A clock time from the owner's words: "3pm", "3:30 pm", "15:00", "noon", "midnight".
 * A bare hour ("at 3") takes `meridiem` if given (from the other end of "3-4pm"), else null:
 * code doesn't guess between 3 AM and 3 PM.
 */
export function clockFrom(text: string | null, meridiem?: "am" | "pm" | null): string | null {
  const t = (text ?? "").trim().toLowerCase();
  if (!t) return null;
  if (/\bnoon\b/.test(t)) return "12:00";
  if (/\bmidnight\b/.test(t)) return "00:00";
  const m = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?|a|p)?\b/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  const mer = m[3] ? (m[3].startsWith("a") ? "am" : "pm") : meridiem ?? null;
  if (min > 59) return null;
  if (mer) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (mer === "pm" ? 12 : 0);
  } else if (!(h === 0 || (h >= 13 && h <= 23))) {
    return null; // "3" or "9:30" with no am/pm: ask rather than guess. "15:00" and "0:30" are clear.
  }
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/** A clock time as written: exact minutes when unambiguous ("3pm", "15:00", "noon"), or a bare 1–12 hour. */
type Parsed = { fixed: true; mins: number } | { fixed: false; h: number; m: number };

function parseClock(text: string | null): Parsed | null {
  const exact = clockFrom(text);
  if (exact) return { fixed: true, mins: Number(exact.slice(0, 2)) * 60 + Number(exact.slice(3)) };
  const m = (text ?? "").trim().match(/\b(\d{1,2})(?::(\d{2}))?\b/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  return h >= 1 && h <= 12 && min <= 59 ? { fixed: false, h, m: min } : null;
}

const options = (p: Parsed) => (p.fixed ? [p.mins] : [(p.h % 12) * 60 + p.m, (p.h % 12) * 60 + p.m + 720]);
const after = (from: number, to: number) => (to - from + 1440) % 1440; // minutes forward, across midnight
const hhmmOf = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;

/**
 * Start and end times ("HH:MM") from the owner's words, inferring am/pm when it isn't
 * written, because the event is always confirmed before it's saved. In order:
 *   1. written am/pm, 24-hour times, noon/midnight;
 *   2. the other end of a range: the start is whichever reading ends soonest before the
 *      end ("7-9pm" = 7 PM, "11-1pm" = 11 AM), the end whichever comes soonest after the start;
 *   3. the model's am/pm hint, when the message made it clear ("dinner at 7"). In a range it
 *      decides the end, and the start is whichever reading ends soonest before it ("11:30 to 3",
 *      pm = 11:30 AM–3 PM). A bare 12 under a hint is always noon;
 *   4. today: the next time that clock reading comes round (from 90 minutes ago, so an event
 *      that just started still counts): "1:15" said at 12:54 = 1:15 PM;
 *   5. otherwise waking hours: 7–11 = AM, 12–6 = PM.
 * A written time that isn't a time at all comes back in `bad`.
 */
export function resolveTimes(
  startText: string | null,
  endText: string | null,
  opts: { hint?: "am" | "pm" | null; today?: boolean; clock?: string } = {},
): { start: string | null; end: string | null; bad: ("start" | "end")[] } {
  const s = parseClock(startText);
  const e = parseClock(endText);
  const bad: ("start" | "end")[] = [];
  if (startText?.trim() && !s) bad.push("start");
  if (endText?.trim() && !e) bad.push("end");

  const hinted = (p: Parsed) => (p.fixed ? p.mins : p.h === 12 ? options(p)[1] : options(p)[opts.hint === "am" ? 0 : 1]);
  const alone = (p: Parsed): number => {
    if (p.fixed) return p.mins;
    const [am, pm] = options(p);
    if (opts.hint) return hinted(p);
    if (opts.today && opts.clock && /^\d{2}:\d{2}$/.test(opts.clock)) {
      const from = Number(opts.clock.slice(0, 2)) * 60 + Number(opts.clock.slice(3)) - 90;
      return [am, pm].find((c) => c >= from) ?? pm;
    }
    return p.h >= 7 && p.h <= 11 ? am : pm;
  };
  const soonestAfter = (from: number, p: Parsed) =>
    options(p).filter((c) => c !== from).sort((x, y) => after(from, x) - after(from, y))[0];
  const soonestBefore = (to: number, p: Parsed) =>
    options(p).filter((c) => c !== to).sort((x, y) => after(x, to) - after(y, to))[0];

  let start: number | null = null;
  let end: number | null = null;
  if (s && e) {
    if (!s.fixed && (e.fixed || opts.hint)) {
      end = hinted(e);
      start = soonestBefore(end, s);
    } else {
      start = alone(s);
      end = e.fixed ? e.mins : soonestAfter(start, e);
    }
  } else if (s) start = alone(s);
  else if (e) end = alone(e);
  return { start: start == null ? null : hhmmOf(start), end: end == null ? null : hhmmOf(end), bad };
}
const fmtClock12 = (hhmm: string) => {
  const h = Number(hhmm.slice(0, 2));
  return `${h % 12 || 12}:${hhmm.slice(3)} ${h < 12 ? "AM" : "PM"}`;
};

/**
 * In a message that lists several events, one that only says when it ends ("eat until
 * 2:15" after "run 1:15 to 1:45") starts when the event before it on the same day ended.
 * Done in code because the model doesn't always copy that time across.
 */
export function chainEventStarts<T extends { name: string; input: Record<string, unknown> }>(calls: T[]): T[] {
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
  // Only the event just before counts: if it has no end, there's nothing to chain from (the start is asked).
  let prev: { end: string | null; day: string | null } | null = null;
  return calls.map((c) => {
    if (c.name !== "add_event") return c;
    const day = text(c.input.date_text);
    const start = text(c.input.start_text);
    const end = text(c.input.end_text);
    const out = !start && end && prev?.end && prev.day === day ? { ...c, input: { ...c.input, start_text: prev.end } } : c;
    prev = { end, day };
    return out;
  });
}

// The owner's own words for "this repeats every week". Checked in code so the model can't add a repeat on its own.
const REPEAT_WORDS = /\b(weekly|recurring|repeat(s|ing)?|every\s+week|each\s+week|every\s+(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(day)?s?|(mon|tues|wednes|thurs|fri|satur|sun)days)\b/i;

const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** "Every Saturday", "Every Saturday until Dec 12". */
const repeatsLabel = (date: string, until: string | null) =>
  `Every ${WEEKDAY_NAMES[new Date(`${date}T12:00:00`).getDay()]}${until ? ` until ${fmtDay(until)}` : ""}`;

const addEvent: ToolDef = {
  name: "add_event",
  display: "Calendar event",
  confirm: { title: "Add to Google Calendar?", action: "Add" },
  definition: {
    name: "add_event",
    description:
      "Something to put on the owner's Google Calendar at a date (and usually a time): 'dentist friday 3pm', " +
      "'dinner with Sam tomorrow 7-9pm at Tatte', 'flight to SF Nov 3', or one that repeats every week ('weekly recurring event saturday 5pm: mock interview'). " +
      "Not for reminders without a calendar slot ('remind me to…' is add_reminder).",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["title", "date_text", "start_text", "end_text", "am_pm", "weekly", "until_text", "location", "confidence"],
      properties: {
        title: { type: "string", description: "What the event is, copied exactly from the message, without the date, time, place or how often it repeats." },
        date_text: { type: ["string", "null"], description: "The day exactly as written ('friday', 'tomorrow', 'Nov 3', '11/3'). Null if none." },
        start_text: {
          type: ["string", "null"],
          description:
            "The start time exactly as written ('3pm', '7', '1:15', 'noon'), am/pm or not. When the message lists events in order and this one only says " +
            "when it ends ('eat until 2:15' after 'run 1:15 to 1:45'), copy the time the event before it ends ('1:45'). 'During that same period' or " +
            "'at the same time' copies that event's start. Null only if no time applies (an all-day event).",
        },
        end_text: {
          type: ["string", "null"],
          description: "The end time exactly as written ('9pm' in '7-9pm', '2:15' in 'until 2:15', '3:30' in 'get home around 3:30'). For 'that same period', copy that event's end. Null if not said.",
        },
        am_pm: {
          type: ["string", "null"],
          enum: ["am", "pm", null],
          description: "Only when the times have no am/pm written but the message makes it clear: 'dinner at 7' or 'tonight at 9' = pm, 'breakfast at 8' or 'this morning' = am. Null otherwise; code works out the rest.",
        },
        weekly: {
          type: "boolean",
          description: "True only when the owner says this event repeats every week ('weekly', 'recurring', 'every week', 'every Saturday'). False for a one-time event.",
        },
        until_text: { type: ["string", "null"], description: "For a weekly event, when it stops, exactly as written ('Dec 12' in 'until Dec 12'). Null if not said." },
        location: { type: ["string", "null"], description: "Where, copied exactly ('at Tatte' = 'Tatte'). Null if not said." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const title = verbatim(input.title, ctx.text) ?? (typeof input.title === "string" ? input.title.trim() : "");
    if (!title) return { status: "invalid", detail: "The event needs a name." };
    const dateText = verbatim(input.date_text, ctx.text);
    // No day said = today. A day that was said but can't be read is asked, not assumed.
    const date = dateText ? dueFrom(dateText, ctx.today) : ctx.today;
    const startText = verbatim(input.start_text, ctx.text);
    const endText = verbatim(input.end_text, ctx.text);
    const hint = input.am_pm === "am" || input.am_pm === "pm" ? input.am_pm : null;
    const { start, end, bad } = resolveTimes(startText, endText, { hint, today: date === ctx.today, clock: ctx.clock });
    const location = verbatim(input.location, ctx.text);
    // All day only when no time at all was said; an end with no start asks for the start.
    const allDay = !startText && !endText;
    // Weekly only when the model says so and the owner's words do too, so a one-off never repeats by mistake.
    const weekly = input.weekly === true && REPEAT_WORDS.test(ctx.text);
    const untilText = weekly ? verbatim(input.until_text, ctx.text) : null;
    const until = untilText ? dueFrom(untilText, ctx.today) : null;
    if (untilText && !until) return { status: "invalid", detail: `Couldn't read when it stops ("${untilText}"). Say a date, like "until Dec 12".` };
    if (until && date && until < date) return { status: "invalid", detail: `It would stop (${fmtDay(until)}) before it starts (${fmtDay(date)}).` };
    const count = until && date ? Math.floor(daysBetween(date, until) / 7) + 1 : null;
    const resolved: Resolved = { title, date, start, end: bad.includes("end") ? null : end, allDay, location, weekly, until, count };
    const missing: MissingField[] = [];
    if (!date) missing.push({ name: "date", label: dateText ? `Date ("${dateText}")` : "Date", type: "date" });
    if (!allDay && !start) missing.push({ name: "start", label: startText ? `Start time ("${startText}")` : "Start time", type: "time" });
    if (missing.length) return { status: "missing", resolved, title: `Calendar: ${title}`, missing };

    const when = resolved.allDay ? "all day" : end ? `${fmtClock12(start!)}–${fmtClock12(end)}` : fmtClock12(start!);
    const fields: [string, string][] = [["Event", title], ["Date", fmtDay(date!)], ["Time", when]];
    if (weekly) fields.splice(1, 1, ["Repeats", repeatsLabel(date!, until)], ["Starts", fmtDay(date!)]);
    if (location) fields.push(["Where", location]);
    const on = weekly ? `${repeatsLabel(date!, until).replace(/^Every/, "every")}, starting ${fmtDay(date!)}` : fmtDay(date!);
    // Always asked first: it writes to Google, outside the app, and chat Undo can't reach it.
    return {
      status: "ready", resolved, fields,
      warnings: [`“${title}”, ${on}, ${when}${location ? `, at ${location}` : ""}`],
    };
  },
  fill(r, values) {
    const out = { ...r };
    if (!out.date) {
      const v = String(values.date ?? "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return "Pick a date.";
      out.date = v;
    }
    if (!out.allDay && !out.start) {
      const v = String(values.start ?? "").trim();
      if (!/^\d{2}:\d{2}$/.test(v)) return "Pick a start time.";
      out.start = v;
    }
    return out;
  },
  async commit(r, db) {
    const { createAdminClient } = await import("@/utils/supabase/admin");
    const { createEvent } = await import("@/lib/google/calendar");
    const { refreshWatch } = await import("@/lib/watch/refresh");
    const admin = createAdminClient();
    if (!admin) return { status: "failed", detail: "SUPABASE_SECRET_KEY is not set on the server." };
    // The Google switch was checked before commit (TOOL_FEATURE in run.ts).
    const userId = (await db.auth.getClaims()).data?.claims?.sub;
    if (!userId) return { status: "failed", detail: "Not signed in." };
    const { data: settings } = await db.from("settings").select("timezone").eq("id", 1).single();
    let created: { id: string };
    try {
      created = await createEvent({ admin, userId }, settings?.timezone ?? "America/New_York", {
        calendarId: "primary", title: String(r.title), allDay: Boolean(r.allDay), date: String(r.date),
        start: (r.start as string | null) ?? null, end: (r.end as string | null) ?? null, location: (r.location as string | null) ?? null,
        weekly: r.weekly ? { count: (r.count as number | null) ?? null } : null,
      });
    } catch (e) {
      return { status: "failed", detail: e instanceof Error ? e.message : "Google Calendar didn't take it." };
    }
    // Show it on Watch right away.
    const { data: cals } = await admin.from("watch_sources").select("id").eq("kind", "calendar").eq("user_id", userId);
    if (cals?.length) await refreshWatch(admin, { ids: cals.map((c) => c.id), force: true, userId }).catch(() => {});
    const when = r.allDay ? "all day" : fmtClock12(String(r.start));
    // Not in the actions log (it lives in Google): the card's Undo deletes it there instead.
    const day = r.weekly ? repeatsLabel(String(r.date), (r.until as string | null) ?? null) : fmtDay(String(r.date));
    return { status: "saved", label: `Calendar: ${r.title}, ${day}, ${when}`, actionId: null, googleEvent: { calendarId: "primary", eventId: created.id } };
  },
};

// ---- Portfolio (public site, through its editor API) -----------------------------------
//
// Every portfolio change is asked first (the site is public; chat Undo can't reach it).
// Text is the owner's: each phrase must appear in the message, or it's left out and the
// card says so. Editing whole items stays in the Portfolio tab's forms.

const PORTFOLIO_LIVE = "It's live on the site 1–2 minutes after saving.";

/** The owner's phrases from a model-proposed list: kept only when they appear in the message. */
function ownWords(xs: unknown, text: string): { kept: string[]; dropped: string[] } {
  const kept: string[] = [], dropped: string[] = [];
  for (const x of Array.isArray(xs) ? xs : []) {
    if (typeof x !== "string" || !x.trim()) continue;
    const v = verbatim(x.trim(), text);
    if (v) kept.push(v);
    else dropped.push(x.trim());
  }
  return { kept, dropped };
}
const droppedNote = (d: string[]) => (d.length ? ` Left out (not in your words): ${d.map((x) => `“${x}”`).join(", ")}.` : "");

const MONTH_NAMES_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "february 2026", "Feb '26", "feb" (this year) -> "Feb 2026". Null if no month is named. */
export function monthLabelFrom(text: string | null, today: string): string | null {
  const t = (text ?? "").toLowerCase();
  const m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\b/);
  if (!m) return null;
  const y = t.match(/\b(20\d{2})\b/) ?? t.match(/['’](\d{2})\b/);
  const year = y ? (y[1].length === 2 ? `20${y[1]}` : y[1]) : today.slice(0, 4);
  return `${MONTH_NAMES_SHORT[MONTH_NAMES.indexOf(m[1])]} ${year}`;
}

const portfolioAddProject: ToolDef = {
  name: "portfolio_add_project",
  display: "Portfolio project",
  definition: {
    name: "portfolio_add_project",
    description:
      "Add a project to the owner's public portfolio website, e.g. 'add Talos to my portfolio: personal tracking PWA, Next.js, Supabase, Full-Stack'. " +
      "Copy every phrase exactly from the message; never write or improve text.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["title", "bullets", "skills", "tags", "date_range", "repo_url", "confidence"],
      properties: {
        title: { type: "string", description: "Project name, copied exactly." },
        bullets: { type: "array", items: { type: "string" }, description: "Descriptions copied exactly from the message; the first is the one-line summary. Empty if none." },
        skills: { type: "array", items: { type: "string" }, description: "Technologies the owner named, copied exactly." },
        tags: { type: "array", items: { type: "string", enum: ["Full-Stack", "ML", "Data Science", "CV", "NLP"] }, description: "Only if the owner named one of these." },
        date_range: { type: ["string", "null"], description: "Dates exactly as written ('Oct 2026 – Nov 2026'). Null if none." },
        repo_url: { type: ["string", "null"], description: "A repo link exactly as written. Null if none." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const title = verbatim(input.title, ctx.text);
    if (!title?.trim()) return { status: "invalid", detail: "Name the project exactly as it should appear." };
    const bullets = ownWords(input.bullets, ctx.text);
    const skills = ownWords(input.skills, ctx.text);
    const tags = (Array.isArray(input.tags) ? input.tags : []).filter((t): t is string =>
      typeof t === "string" && ["Full-Stack", "ML", "Data Science", "CV", "NLP"].includes(t) && new RegExp(`\\b${t.replace("-", "[- ]?")}\\b`, "i").test(ctx.text));
    const dateRange = verbatim(input.date_range, ctx.text);
    const url = verbatim(input.repo_url, ctx.text);
    const repoUrl = url && /^https?:\/\//.test(url) ? url : null;
    const resolved: Resolved = { title: title.trim(), bullets: bullets.kept, skills: skills.kept, tags, dateRange, repoUrl };
    const fields: [string, string][] = [["Project", title.trim()]];
    if (bullets.kept.length) fields.push(["Summary", bullets.kept[0]]);
    if (skills.kept.length) fields.push(["Skills", skills.kept.join(", ")]);
    if (tags.length) fields.push(["Tags", tags.join(", ")]);
    return {
      status: "ready", resolved, fields,
      warnings: [`Add “${title.trim()}” to the top of your public portfolio's Projects${skills.kept.length ? ` (${skills.kept.join(", ")})` : ""}?${droppedNote([...bullets.dropped, ...skills.dropped])} ${PORTFOLIO_LIVE}`],
    };
  },
  async commit(r) {
    const { addItem } = await import("@/lib/portfolio/ops");
    try {
      await addItem("projects", {
        title: String(r.title), bullets: r.bullets as string[], skills: r.skills as string[], tags: r.tags as string[],
        dateRange: (r.dateRange as string | null) ?? undefined, repoUrl: (r.repoUrl as string | null) ?? undefined,
      });
    } catch (e) {
      return { status: "failed", detail: e instanceof Error ? e.message : "The portfolio didn't take it." };
    }
    return { status: "saved", label: `Portfolio: added project ${r.title} (live in 1–2 min)`, actionId: null };
  },
};

const portfolioSetMonth: ToolDef = {
  name: "portfolio_set_timeline_month",
  display: "Portfolio timeline",
  definition: {
    name: "portfolio_set_timeline_month",
    description:
      "Set one month on the owner's public portfolio timeline, e.g. 'portfolio timeline Oct 2026: SWE Intern at Flexcar'. " +
      "One call per month (a Jun–Aug internship is three calls). Copy every entry exactly.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["month_text", "employer", "courses", "certs", "projects", "confidence"],
      properties: {
        month_text: { type: "string", description: "The month exactly as written ('Oct 2026', 'february')." },
        employer: { type: "array", items: { type: "string" }, description: "Jobs or roles that month, copied exactly." },
        courses: { type: "array", items: { type: "string" }, description: "Classes that month, copied exactly." },
        certs: { type: "array", items: { type: "string" }, description: "Certifications that month, copied exactly." },
        projects: { type: "array", items: { type: "string" }, description: "Project names that month, copied exactly." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const monthLabel = monthLabelFrom(verbatim(input.month_text, ctx.text), ctx.today);
    if (!monthLabel) return { status: "invalid", detail: "Name the month (like Oct 2026)." };
    const lists = Object.fromEntries((["employer", "courses", "certs", "projects"] as const).map((k) => [k, ownWords(input[k], ctx.text)]));
    const kept = Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v.kept]));
    const dropped = Object.values(lists).flatMap((v) => v.dropped);
    if (!Object.values(kept).some((v) => v.length)) return { status: "invalid", detail: `Nothing to put on ${monthLabel}.${droppedNote(dropped)}` };
    // Setting a month replaces what's there: say so when it already has entries.
    let replaces = "";
    try {
      const { getContent } = await import("@/lib/portfolio/client");
      const { items } = await getContent<{ monthLabel: string }>("timeline");
      if (items.some((m) => m.monthLabel === monthLabel)) replaces = ` This replaces what's on ${monthLabel} now.`;
    } catch {
      // Unreachable now; the save will report it.
    }
    const entries = Object.values(kept).flat();
    return {
      status: "ready", resolved: { monthLabel, ...kept }, fields: [["Month", monthLabel], ["Entries", entries.join(", ")]],
      warnings: [`Set ${monthLabel} on your public portfolio timeline to: ${entries.join(", ")}?${replaces}${droppedNote(dropped)} ${PORTFOLIO_LIVE}`],
    };
  },
  async commit(r) {
    const { setMonth } = await import("@/lib/portfolio/ops");
    try {
      await setMonth({
        monthLabel: String(r.monthLabel), employer: r.employer as string[], courses: r.courses as string[],
        certs: r.certs as string[], projects: r.projects as string[],
      });
    } catch (e) {
      return { status: "failed", detail: e instanceof Error ? e.message : "The portfolio didn't take it." };
    }
    return { status: "saved", label: `Portfolio: timeline ${r.monthLabel} set (live in 1–2 min)`, actionId: null };
  },
};

const portfolioAddCard: ToolDef = {
  name: "portfolio_add_card",
  display: "Portfolio card",
  definition: {
    name: "portfolio_add_card",
    description:
      "Add an experience or certification card to the owner's public portfolio, e.g. 'add a portfolio card: SWE Intern @ Flexcar, built the fleet dashboard, React, Go'. " +
      "Copy every phrase exactly. Logos are added in the Portfolio tab.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["section", "title", "bullets", "skills", "confidence"],
      properties: {
        section: { type: "string", enum: ["experience", "certification"] },
        title: { type: "string", description: "Card title copied exactly, usually 'Role @ Company'." },
        bullets: { type: "array", items: { type: "string" }, description: "What the owner said they did, copied exactly." },
        skills: { type: "array", items: { type: "string" }, description: "Technologies named, copied exactly." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const title = verbatim(input.title, ctx.text);
    if (!title?.trim()) return { status: "invalid", detail: "Give the card title exactly as it should appear." };
    const section = input.section === "certification" ? "certification" : "experience";
    const bullets = ownWords(input.bullets, ctx.text);
    const skills = ownWords(input.skills, ctx.text);
    return {
      status: "ready", resolved: { section, title: title.trim(), bullets: bullets.kept, skills: skills.kept },
      fields: [["Card", title.trim()], ["Section", section], ...(bullets.kept.length ? [["Bullets", bullets.kept.join(" · ")] as [string, string]] : [])],
      warnings: [`Add “${title.trim()}” to the top of your public portfolio's ${section === "experience" ? "Experiences" : "Certifications"} (no logo)?${droppedNote([...bullets.dropped, ...skills.dropped])} ${PORTFOLIO_LIVE}`],
    };
  },
  async commit(r) {
    const { addItem } = await import("@/lib/portfolio/ops");
    try {
      await addItem("cards", { section: r.section as "experience" | "certification", title: String(r.title), logo: "", bullets: r.bullets as string[], skills: r.skills as string[] });
    } catch (e) {
      return { status: "failed", detail: e instanceof Error ? e.message : "The portfolio didn't take it." };
    }
    return { status: "saved", label: `Portfolio: added card ${r.title} (live in 1–2 min)`, actionId: null };
  },
};

const portfolioSetHidden: ToolDef = {
  name: "portfolio_set_hidden",
  display: "Portfolio hide/show",
  definition: {
    name: "portfolio_set_hidden",
    description: "Hide an item from the owner's public portfolio (kept in the data) or show it again, e.g. 'hide the blackjack project from my portfolio'.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["file", "match", "hidden", "confidence"],
      properties: {
        file: { type: "string", enum: ["projects", "timeline", "cards"] },
        match: { type: "string", description: "The item's title (or month like 'Feb 2026') as the owner wrote it." },
        hidden: { type: "boolean", description: "true to hide, false to show again." },
        confidence,
      },
    },
  },
  async check(input) {
    const file = ["projects", "timeline", "cards"].includes(String(input.file)) ? (String(input.file) as "projects" | "timeline" | "cards") : null;
    if (!file || typeof input.match !== "string") return { status: "invalid", detail: "Say which portfolio item." };
    const { getContent } = await import("@/lib/portfolio/client");
    const { findOne, keyOf } = await import("@/lib/portfolio/types");
    let name: string;
    try {
      const { items } = await getContent<Record<string, unknown>>(file);
      name = String(items[findOne(items, keyOf(file), input.match)][keyOf(file)]);
    } catch (e) {
      return { status: "invalid", detail: e instanceof Error ? e.message : "Couldn't read the portfolio." };
    }
    const hidden = input.hidden !== false;
    return {
      status: "ready", resolved: { file, match: name, hidden }, fields: [["Item", name], ["Change", hidden ? "Hide" : "Show"]],
      warnings: [`${hidden ? "Hide" : "Show"} “${name}” on your public portfolio?${hidden ? " It stays in the data; you can show it again." : ""} ${PORTFOLIO_LIVE}`],
    };
  },
  async commit(r) {
    const { setHidden } = await import("@/lib/portfolio/ops");
    try {
      await setHidden(r.file as "projects" | "timeline" | "cards", String(r.match), Boolean(r.hidden));
    } catch (e) {
      return { status: "failed", detail: e instanceof Error ? e.message : "The portfolio didn't take it." };
    }
    return { status: "saved", label: `Portfolio: ${r.hidden ? "hid" : "showed"} ${r.match} (live in 1–2 min)`, actionId: null };
  },
};

// ---- Recommendations & Experiences ------------------------------------------------------

type PendingExp = { id: string; title: string; category: string; recommended_by: string | null };

async function pendingExperiences(db: Db): Promise<PendingExp[]> {
  const { data } = await db.from("life_experiences").select("id, title, category, recommended_by").eq("status", "pending").is("deleted_at", null);
  return data ?? [];
}

/** The owner's live Recommendations category it names (any case), or null. */
const expCategory = (v: unknown, ctx: Pick<Ctx, "experienceCategories">) => liveMatch(ctx.experienceCategories ?? DEFAULT_EXPERIENCE_ROWS, v);
const categoryOptions = (ctx: Pick<Ctx, "experienceCategories">) => liveNames(ctx.experienceCategories ?? DEFAULT_EXPERIENCE_ROWS);

/** Card fields for checking a pending item off. */
const completeOption = (e: PendingExp) => ({
  resolved: { mode: "complete", id: e.id, title: e.title } as Resolved,
  fields: [["Done", e.title], ["Category", e.category], ...(e.recommended_by ? [["Recommended by", e.recommended_by] as [string, string]] : [])] as [string, string][],
});

/** The pending items a phrase means: one clear match, a few close ones, or none. */
function pickPending(said: string, pending: PendingExp[]) {
  const hits = closest(said, pending, (e) => [e.title]);
  if (!hits.length) return { kind: "none" as const };
  if (hits.length > 1 && hits[1].score > hits[0].score - 0.15) return { kind: "ambiguous" as const, items: hits.map((h) => h.item) };
  return { kind: "one" as const, item: hits[0].item };
}

const addExperience: ToolDef = {
  name: "add_experience",
  display: "Recommendation",
  definition: {
    name: "add_experience",
    description:
      "Something recommended to the owner to read, watch, listen to, eat at, try or do: 'add Atomic Habits to books recommended by Sarah', " +
      "'Dave says I should try bouldering', 'Mom recommended the Roth IRA', 'add Kendrick's new album'. Also something they already did that " +
      "isn't on their list ('I did a bouldering class, Dave recommended it'): set completed. Finishing something already on the list is complete_experience. " +
      "Not a reminder, journal entry or spending.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["title", "category", "recommended_by", "completed", "confidence"],
      properties: {
        title: { type: "string", description: "The thing itself, copied as the owner wrote it ('Atomic Habits', 'Japan trip')." },
        // The enum is the owner's live list, filled in per message (withOwnerLists).
        category: { type: ["string", "null"], enum: [...liveNames(DEFAULT_EXPERIENCE_ROWS), null], description: "The closest of the owner's categories. Null if none fits." },
        recommended_by: { type: ["string", "null"], description: "Who or what recommended it, copied as written ('Sarah', 'Twitter'). Null if not said." },
        completed: { type: "boolean", description: "True only if the owner says they already did it." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const title = verbatim(input.title, ctx.text)?.trim();
    if (!title) return { status: "invalid", detail: "Couldn't tell what the recommendation is." };
    const recommendedBy = verbatim(input.recommended_by, ctx.text)?.trim() || null;
    const completed = input.completed === true;
    const category = expCategory(input.category, ctx);
    // Already on the list and now done: check that one off rather than add a second.
    if (completed) {
      const hit = pickPending(title, await pendingExperiences(ctx.db));
      if (hit.kind === "one") {
        const o = completeOption(hit.item);
        return { status: "ready", ...o, warnings: [] };
      }
    }
    // The categories on offer, so fill can check the card's pick (it has no ctx).
    const resolved: Resolved = { mode: "add", title, category, recommended_by: recommendedBy, completed, category_options: categoryOptions(ctx) };
    if (!category) {
      return { status: "missing", resolved, title: completed ? `Experience: ${title}` : `Recommendation: ${title}`,
        missing: [{ name: "category", label: "Category", type: "select", options: categoryOptions(ctx) }] };
    }
    const fields: [string, string][] = [[completed ? "Done" : "To try", title], ["Category", category]];
    if (recommendedBy) fields.push(["Recommended by", recommendedBy]);
    return { status: "ready", resolved, fields, warnings: [] };
  },
  fill(r, values) {
    const options = Array.isArray(r.category_options) ? (r.category_options as string[]) : liveNames(DEFAULT_EXPERIENCE_ROWS);
    const want = String(values.category ?? "").trim().toLowerCase();
    const category = options.find((c) => c.toLowerCase() === want);
    return category ? { ...r, category } : "Pick a category.";
  },
  commit: commitExperience,
};

const completeExperience: ToolDef = {
  name: "complete_experience",
  display: "Experience",
  definition: {
    name: "complete_experience",
    description:
      "The owner finished or did something from their recommendations list: 'I finished Atomic Habits', 'checked off the Japan trip', " +
      "'watched Severance', 'went to Joe's Pizza finally'. Code matches it to the list.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["title", "confidence"],
      properties: {
        title: { type: "string", description: "What they finished, copied as the owner wrote it ('Atomic Habits', 'the Japan trip')." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const title = verbatim(input.title, ctx.text)?.trim();
    if (!title) return { status: "invalid", detail: "Couldn't tell what was finished." };
    const hit = pickPending(title, await pendingExperiences(ctx.db));
    if (hit.kind === "one") {
      const o = completeOption(hit.item);
      return { status: "ready", ...o, warnings: [] };
    }
    if (hit.kind === "ambiguous") return { status: "ambiguous", title: "Which one?", options: hit.items.map(completeOption) };
    // Not on the list: offer to log it straight to Experiences.
    return {
      status: "missing",
      resolved: { mode: "add", title, category: null, recommended_by: null, completed: true, category_options: categoryOptions(ctx) },
      title: `"${title}" isn't on your list. Log it as an experience?`,
      missing: [{ name: "category", label: "Category", type: "select", options: categoryOptions(ctx) }],
    };
  },
  fill: (r, values) => addExperience.fill!(r, values),
  commit: commitExperience,
};

async function commitExperience(r: Resolved, db: Db): Promise<Commit> {
  if (r.mode === "complete") {
    const out = await rpc(db, "complete_experience", { p_id: r.id, p_tool: "complete_experience" });
    if (out?.status === "not_found") return { status: "failed", detail: `"${r.title}" was already checked off.` };
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    return { status: "saved", label: `Done: ${String(out.row.title)} (${String(out.row.category)}). Add a note or rating in Recommendations.`, actionId: out.action_id ?? null };
  }
  if (typeof r.category !== "string" || !r.category) return { status: "failed", detail: "Pick a category." };
  const out = await rpc(db, "add_experience", {
    p_title: r.title, p_category: r.category, p_recommended_by: r.recommended_by, p_completed: r.completed === true, p_tool: "add_experience",
  });
  if (out?.status === "conflict") return { status: "failed", detail: `"${String(out.existing?.title ?? r.title)}" is already on your list.` };
  if (out?.status !== "saved" || !out.row) return { status: "failed" };
  const row = out.row;
  const by = row.recommended_by ? `, from ${String(row.recommended_by)}` : "";
  return { status: "saved", label: `${row.status === "completed" ? "Experience" : "To try"}: ${String(row.title)} (${String(row.category)}${by})`, actionId: out.action_id ?? null };
}

const WRITE_TOOLS = [
  "log_weight", "log_saved_meal", "log_food", "log_food_estimate", "log_leetcode", "add_note",
  "save_meal", "save_food", "add_application", "plan_application", "update_application", "log_callback", "log_run", "add_reminder", "add_long_term_reminder", "add_event",
  "portfolio_add_project", "portfolio_set_timeline_month", "portfolio_add_card", "portfolio_set_hidden",
  "add_subscription", "cancel_subscription", "log_spending", "log_saved_spend", "add_experience", "complete_experience",
] as const;

/** Returned when nothing fits confidently. Its candidates become the "Where does this go?" options. */
export const NO_MATCH: Anthropic.Tool = {
  name: "no_match",
  description:
    "Use when no tool clearly fits, or you'd be guessing. List up to 3 plausible readings, most likely first, " +
    "each with the arguments that tool would take as a JSON string.",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["candidates"],
    properties: {
      candidates: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["tool", "args_json", "confidence"],
          properties: {
            tool: { type: "string", enum: [...WRITE_TOOLS] },
            args_json: { type: "string", description: "That tool's arguments as a JSON object." },
            confidence,
          },
        },
      },
    },
  },
};

export const TOOLS: Record<string, ToolDef> = Object.fromEntries(
  [
    addReminder, addLongTermReminder, importLiftoff, addEvent, portfolioAddProject, portfolioSetMonth, portfolioAddCard, portfolioSetHidden,
    logWeight, updateWeight, logRun, logSavedMeal, logFood, logFoodEstimate, logLeetcode, addNote,
    saveMeal, updateMeal, saveFood, applyFoodUpdate, addApplication, planApplication, updateApplication, applyApplicationUpdate, logCallback,
    addSubscription, cancelSubscription, logSpending, logSavedSpend, saveEod, addExperience, completeExperience,
  ].map((t) => [t.name, t]),
);

/**
 * The model's tool list, in a fixed order so the request prefix stays identical.
 * Strict tools together may declare at most 16 nullable/union fields (an API limit);
 * check this when adding a strict tool.
 */
export const MODEL_TOOLS: Anthropic.Tool[] = [...WRITE_TOOLS.map((n) => TOOLS[n].definition!), NO_MATCH];
