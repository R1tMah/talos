// log_weight for the MCP connector (spec 5.1). Same checks and the same database
// functions as chat's log_weight: the number must be one the owner typed, the range is
// chat's (lib/validate.ts LIMITS), and the write goes through save_weight / update_weight.
// One difference, decided for the connector: a second weight on the same logical day
// replaces the first without asking, logged as an edit so Undo brings the old value back.

import { replaceWeight, saveWeight, typed } from "@/lib/agent/tools";
import { addDays, fmtDay, logicalDateIn } from "@/lib/date";
import { LIMITS } from "@/lib/validate";
import type { ConnectorDb, ConnectorTool, ToolOutcome } from "./types";

/** Who the actions log records as the writer, so connector writes can be told from chat's. */
export const WEIGHT_TOOL = "mcp:log_weight";

const KG_PER_LB = 0.45359237;
/** How far back logged_on may go: the same bound chat uses for "N days ago". */
const MAX_DAYS_BACK = 60;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// ---- Reading the owner's words ------------------------------------------------------
// One rule: every number in source_text is read with the word written right after it.
// A weight unit there (lb, kg) is that number's unit; another unit (cal, g, min, mi, am, ...)
// or a $ in front means it isn't a weight; no unit means it could be one.

/** A number, an optional $ before it, and the word right after it. */
const NUMBER_WORD = /(\$\s*)?(\d+(?:\.\d+)?)(?:\s*([a-z%]+))?/gi;
const WEIGHT_UNIT: Record<string, "lb" | "kg"> = {
  lb: "lb", lbs: "lb", pound: "lb", pounds: "lb",
  kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg", kilogram: "kg", kilograms: "kg",
};
const OTHER_UNIT = new Set([
  "cal", "cals", "calorie", "calories", "kcal", "g", "gs", "gram", "grams", "protein", "p", "carb", "carbs", "c", "fat", "f",
  "oz", "ml", "min", "mins", "minute", "minutes", "h", "hr", "hrs", "hour", "hours", "m", "s", "sec", "secs",
  "mi", "mile", "miles", "km", "k", "step", "steps", "rep", "reps", "set", "sets", "x", "am", "pm", "%", "percent",
]);

type Token = { n: number; unit: "lb" | "kg" | null; weight: boolean };

export function readNumbers(text: string): Token[] {
  return [...text.matchAll(NUMBER_WORD)].map((m) => {
    const word = m[3]?.toLowerCase() ?? "";
    const unit = WEIGHT_UNIT[word] ?? null;
    return { n: Number(m[2]), unit, weight: !m[1] && (unit != null || !OTHER_UNIT.has(word)) };
  });
}

/** The logical day the owner's words name, when they name one plainly. */
function dayNamed(text: string, today: string): string | null {
  const yesterday = /\b(?:yesterday|last night)\b/i.test(text);
  const todayWord = /\b(?:today|this morning|tonight)\b/i.test(text);
  if (yesterday === todayWord) return null;
  return yesterday ? addDays(today, -1) : today;
}

/** The owner's current logical day (4am rollover) in their saved timezone. Throws if settings can't be read. */
export async function ownerToday(db: ConnectorDb, now: Date): Promise<string> {
  const { data, error } = await db.from("settings").select("timezone").eq("id", 1).single();
  if (error || !data) throw new Error("couldn't read settings");
  return logicalDateIn(data.timezone, now);
}

const toLb = (value: number, unit: "lb" | "kg") => (unit === "kg" ? Math.round((value / KG_PER_LB) * 10) / 10 : value);
const inRange = (lb: number) => lb >= LIMITS.weightMin && lb <= LIMITS.weightMax;
const lb1 = (v: unknown) => `${Number(v).toFixed(1)} lb`;

/** A real calendar date in YYYY-MM-DD form. */
function isRealDate(s: string) {
  if (!ISO_DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const refused = (reason: string, code: string): ToolOutcome => ({ status: "refused", reason, code });

export const logWeightTool: ConnectorTool = {
  name: "log_weight",
  title: "Log weight",
  description:
    "Log the owner's body weight from a weigh-in to TALOS. Pass the number exactly as the owner wrote it and their exact words as source_text. " +
    "A second weight for the same day replaces the first (Undo restores it). Returns saved with a receipt, needs_input with a question to ask, or refused with the reason. " +
    "Not for lifting weights or food.",
  annotations: { readOnlyHint: false, destructiveHint: true },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["value", "source_text"],
    properties: {
      value: { type: "number", description: "The weight number the owner typed, unchanged." },
      unit: { type: "string", enum: ["lb", "kg"], description: "Only if the owner said it. Defaults to lb, the unit TALOS keeps weights in." },
      logged_on: { type: "string", format: "date", description: "YYYY-MM-DD, only when the owner names another day. Defaults to today (the day rolls over at 4am)." },
      source_text: { type: "string", description: "The owner's message, copied exactly." },
    },
  },

  async run(db, input, { now }) {
    const text = input.source_text;
    if (typeof text !== "string" || !text.trim()) return refused("source_text (the owner's exact words) is required.", "invalid_input");

    const value = input.value;
    if (value == null) return { status: "needs_input", question: "What weight should I log?" };
    if (typeof value !== "number" || !Number.isFinite(value)) return refused("value must be a number.", "invalid_input");
    if (!typed(value, text)) return refused(`${value} isn't a number in the owner's message, so nothing was saved.`, "not_in_source");

    if (input.unit != null && input.unit !== "lb" && input.unit !== "kg") return refused("unit must be lb or kg.", "invalid_input");
    const tokens = readNumbers(text);
    const mine = tokens.filter((t) => t.n === value && t.weight);
    if (!mine.length) return refused(`${value} is written as something other than a weight in the owner's message, so nothing was saved.`, "not_a_weight");

    // Unit: what the owner wrote after the number, else what the caller passed, else lb. A conflict is asked, not guessed.
    const written = [...new Set(mine.map((t) => t.unit).filter((u) => u != null))];
    const given = input.unit as "lb" | "kg" | undefined;
    if (written.length > 1 || (given && written.length && given !== written[0])) {
      return { status: "needs_input", question: `Is ${value} in lb or kg?`, options: ["lb", "kg"] };
    }
    const unit = written[0] ?? given ?? "lb";
    const weightLb = toLb(value, unit);
    if (!inRange(weightLb)) {
      const shown = unit === "kg" ? `${value} kg (${weightLb} lb)` : `${value} lb`;
      return refused(`${shown} is outside ${LIMITS.weightMin}–${LIMITS.weightMax} lb, so nothing was saved.`, "out_of_range");
    }

    // Another number that would also read as a weight ("164 or 166") is ambiguous: ask which.
    const others = [...new Set(tokens.filter((t) => t.weight && t.n !== value && inRange(toLb(t.n, t.unit ?? unit))).map((t) => t.n))];
    if (others.length) {
      return { status: "needs_input", question: "Which number is the weight to log?", options: [value, ...others].map(String) };
    }

    // Day: logged_on, else the day the owner's words name ("yesterday"), else today. A logged_on that contradicts the words is asked.
    const today = await ownerToday(db, now);
    const named = dayNamed(text, today);
    let date = named ?? today;
    if (input.logged_on != null) {
      if (typeof input.logged_on !== "string" || !isRealDate(input.logged_on)) return refused("logged_on must be a date as YYYY-MM-DD.", "invalid_input");
      if (named && input.logged_on !== named) {
        return { status: "needs_input", question: `Which day is this weight for: ${fmtDay(named)} or ${fmtDay(input.logged_on)}?`, options: [named, input.logged_on] };
      }
      date = input.logged_on;
    }
    if (date > today) return refused(`${date} is after today (${today}), so nothing was saved.`, "future_date");
    if (date < addDays(today, -MAX_DAYS_BACK)) return refused(`${date} is more than ${MAX_DAYS_BACK} days ago; log it from the Weight tab.`, "too_old");

    const first = await saveWeight(db, { date, weight_lb: weightLb, note: null }, WEIGHT_TOOL);
    if (!first) throw new Error("save_weight failed");
    if (first.status === "saved" && first.row) {
      return saved(first.row, first.action_id ?? null, `Saved weight ${lb1(first.row.weight_lb)} for ${fmtDay(String(first.row.logical_date))}.`, null);
    }
    if (first.status !== "conflict" || !first.existing) throw new Error(`save_weight returned ${first.status}`);

    // The day already has a weight: replace it as an edit. The note stays, as chat's Update does when none is given.
    const e = first.existing;
    const out = await replaceWeight(db, { id: String(e.id), date, weight_lb: weightLb, note: (e.note as string | null) ?? null }, WEIGHT_TOOL);
    if (!out) throw new Error("update_weight failed");
    if (out.status !== "saved" || !out.row) {
      return refused(`The weight for ${fmtDay(date)} changed while saving, so nothing was saved. Try again.`, "conflict");
    }
    const summary = Number(e.weight_lb) === Number(out.row.weight_lb)
      ? `${lb1(out.row.weight_lb)} was already the weight for ${fmtDay(date)}; saved again unchanged.`
      : `Replaced ${lb1(e.weight_lb)} with ${lb1(out.row.weight_lb)} for ${fmtDay(date)}.`;
    return saved(out.row, out.action_id ?? null, summary, { weight_lb: Number(e.weight_lb) });
  },
};

function saved(row: Record<string, unknown>, actionId: string | null, summary: string, replaced: { weight_lb: number } | null): ToolOutcome {
  return {
    status: "saved",
    receipt: {
      summary,
      table: "weights",
      row_id: String(row.id),
      logical_date: String(row.logical_date),
      action_id: actionId,
      weight_lb: Number(row.weight_lb),
      replaced,
    },
  };
}
