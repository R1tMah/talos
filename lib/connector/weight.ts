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
// or a $ or minus sign in front means it isn't a weight; no unit means it could be one.

/**
 * A number, with a $ or a minus sign (not a hyphen inside "11-28") before it, and the word
 * right after it, hyphenated or not ("350-calorie"). A comma before a single digit is a
 * decimal comma ("164,5" is 164.5, so 164 alone isn't in it); "164,166" stays two numbers.
 */
const NUMBER_WORD = /(\$\s*|(?<![\w.])-)?(\d+(?:\.\d+|,\d(?!\d))?)(?:\s*-?\s*([a-z%]+))?/gi;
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
    return { n: Number(m[2].replace(",", ".")), unit, weight: !m[1] && (unit != null || !OTHER_UNIT.has(word)) };
  });
}

// ---- Which day ------------------------------------------------------------------------
// One rule: a weight lands on a day the owner's words support. Words that plainly name one
// day ("yesterday", "this morning", "2026-11-28", "11/28", "two days ago") decide it, and a logged_on
// that disagrees is asked. Words that name a day code can't place ("friday", "last week"), or
// several days ("164 yesterday, logging it today"), need logged_on, and it must be one of
// the days they name when they name any code can place. No day words: today, and a logged_on
// for another day is asked, since nothing in the message says so.

/** The two days a phrase is read against: the logical day (4am rollover) and the local calendar date. */
export type Days = { today: string; calendar: string };

const COUNT: Record<string, number> = { one: 1, a: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const pad2 = (n: number) => String(n).padStart(2, "0");

/** "11/28": that month and day in the latest year that isn't after today. Null when it isn't a real date. */
function monthDay(d: Days, mo: number, dy: number): string | null {
  const year = Number(d.today.slice(0, 4));
  for (const y of [year, year - 1]) {
    const s = `${y}-${pad2(mo)}-${pad2(dy)}`;
    if (isRealDate(s) && s <= d.today) return s;
  }
  return null;
}

const DAY_WORDS: [RegExp, (d: Days, m: RegExpMatchArray) => string | null][] = [
  // "Last night" is the evening before the local calendar date: at 2am that's the logical day itself.
  [/\blast night\b/gi, (d) => addDays(d.calendar, -1)],
  [/\byesterday\b/gi, (d) => addDays(d.today, -1)],
  [/\b(?:today|this morning|tonight|this evening|this afternoon)\b/gi, (d) => d.today],
  [/\b(\d{4}-\d{2}-\d{2})\b/g, (_, m) => m[1]],
  [/\b(\d{1,2}|one|a|two|three|four|five|six|seven|eight|nine|ten) days? ago\b/gi, (d, m) => addDays(d.today, -(COUNT[m[1].toLowerCase()] ?? Number(m[1])))],
  [/(?<![\d/])(\d{1,2})\/(\d{1,2})(?![\d/])/g, (d, m) => monthDay(d, Number(m[1]), Number(m[2]))],
  [/\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|\blast week\b|\bthe other day\b/gi, () => null],
];

type DayPick = { date: string } | { ask: string[] };

export function pickDay(text: string, days: Days, loggedOn: string | null): DayPick {
  const { today } = days;
  const named: (string | null)[] = [];
  for (const [re, day] of DAY_WORDS) for (const m of text.matchAll(re)) named.push(day(days, m));
  const known = [...new Set(named.filter((d): d is string => d != null))];
  const unknown = named.some((d) => d == null);
  if (!named.length) return loggedOn == null || loggedOn === today ? { date: today } : { ask: [today, loggedOn] };
  if (known.length === 1 && !unknown) return loggedOn == null || loggedOn === known[0] ? { date: known[0] } : { ask: [known[0], loggedOn] };
  if (loggedOn == null) return { ask: known };
  return !known.length || known.includes(loggedOn) ? { date: loggedOn } : { ask: [...known, loggedOn] };
}

/** The owner's logical day (4am rollover) and local calendar date, in their saved timezone. Throws if settings can't be read. */
export async function ownerDays(db: ConnectorDb, now: Date): Promise<Days> {
  const { data, error } = await db.from("settings").select("timezone").eq("id", 1).single();
  if (error || !data) throw new Error("couldn't read settings");
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: data.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now).map((x) => [x.type, x.value]),
  );
  return { today: logicalDateIn(data.timezone, now), calendar: `${p.year}-${p.month}-${p.day}` };
}

/** The owner's current logical day (4am rollover) in their saved timezone. Throws if settings can't be read. */
export async function ownerToday(db: ConnectorDb, now: Date): Promise<string> {
  return (await ownerDays(db, now)).today;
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

    if (input.logged_on != null && (typeof input.logged_on !== "string" || !isRealDate(input.logged_on))) return refused("logged_on must be a date as YYYY-MM-DD.", "invalid_input");
    const days = await ownerDays(db, now);
    const { today } = days;
    const outside = (d: string) =>
      d > today ? refused(`${d} is after today (${today}), so nothing was saved.`, "future_date")
      : d < addDays(today, -MAX_DAYS_BACK) ? refused(`${d} is more than ${MAX_DAYS_BACK} days ago; log it from the Weight tab.`, "too_old")
      : null;
    if (typeof input.logged_on === "string" && outside(input.logged_on)) return outside(input.logged_on)!;
    const pick = pickDay(text, days, (input.logged_on as string | undefined) ?? null);
    if ("ask" in pick) {
      const choices = pick.ask.filter((d) => isRealDate(d) && !outside(d));
      return choices.length
        ? { status: "needs_input", question: `Which day is this weight for: ${choices.map(fmtDay).join(" or ")}?`, options: choices }
        : { status: "needs_input", question: "Which day is this weight for? (YYYY-MM-DD)" };
    }
    const date = pick.date;
    if (!isRealDate(date)) return refused(`${date} isn't a real date, so nothing was saved.`, "invalid_input");
    if (outside(date)) return outside(date)!;

    const first = await saveWeight(db, { date, weight_lb: weightLb, note: null }, WEIGHT_TOOL);
    if (!first) throw new Error("save_weight failed");
    if (first.status === "saved" && first.row) {
      return saved(first.row, first.action_id ?? null, `Saved weight ${lb1(first.row.weight_lb)} for ${fmtDay(String(first.row.logical_date))}.`, null);
    }
    if (first.status !== "conflict" || !first.existing) throw new Error(`save_weight returned ${first.status}`);

    // The day already has a weight: replace it as an edit. The note stays, as chat's Update does when none is given.
    const e = first.existing;
    // The same value again (a retry, or the owner repeating it): nothing to write. The receipt points
    // at the action that put the row in its current state, so Undo reverts that write.
    if (Number(e.weight_lb) === weightLb) {
      const last = await db.from("actions").select("id").eq("table_name", "weights").eq("row_id", String(e.id)).is("undone_at", null)
        .order("created_at", { ascending: false }).limit(1);
      if (last.error) throw new Error("couldn't read the actions log");
      return saved(e, last.data?.[0]?.id ?? null, `${lb1(e.weight_lb)} was already logged for ${fmtDay(date)}; nothing changed.`, null);
    }
    const out = await replaceWeight(db, { id: String(e.id), date, weight_lb: weightLb, note: (e.note as string | null) ?? null }, WEIGHT_TOOL);
    if (!out) throw new Error("update_weight failed");
    if (out.status !== "saved" || !out.row) {
      return refused(`The weight for ${fmtDay(date)} changed while saving, so nothing was saved. Try again.`, "conflict");
    }
    return saved(out.row, out.action_id ?? null, `Replaced ${lb1(e.weight_lb)} with ${lb1(out.row.weight_lb)} for ${fmtDay(date)}.`, { weight_lb: Number(e.weight_lb) });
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
