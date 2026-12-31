// log_weight for the MCP connector (spec 5.1). Same checks and the same database
// functions as chat's log_weight: the number must be one the owner typed, the range is
// chat's (lib/validate.ts LIMITS), and the write goes through save_weight / update_weight.
// The connector's own rules, decided by the owner: a weight goes on today unless the owner
// names a day within the last 7 (logDay); 2 to 7 days back asks first. A second weight today
// replaces the first without asking, logged as an edit so Undo brings the old value back; a past
// day that already has a weight asks first, showing the one saved there.

import { replaceWeight } from "@/lib/agent/tools/health/replaceWeight";
import { saveWeight } from "@/lib/agent/tools/health/saveWeight";
import { typed } from "@/lib/agent/tools/typed";
import { fmtDay, logicalDateIn } from "@/lib/date";
import { toLb } from "@/lib/toLb";
import { LIMITS } from "@/lib/validate";
import { CONFIRM_TOKEN_PROP, confirmGate, dateConflict, isOutcome, logDay, pastDayLead } from "./args";
import type { ConnectorDb, ConnectorTool, ToolOutcome } from "./types";

/** Who the actions log records as the writer, so connector writes can be told from chat's. */
export const WEIGHT_TOOL = "mcp:log_weight";

// ---- Reading the owner's words ------------------------------------------------------
// One rule: every number in source_text is read with the word written right after it.
// A weight unit there (lb, kg) is that number's unit; another unit (cal, g, min, mi, am, ...)
// or a $ or minus sign in front means it isn't a weight; no unit means it could be one.

/**
 * A number, with a $ or a minus sign (not a hyphen inside "11-28") before it, and the word
 * right after it, hyphenated or not ("350-calorie"). A comma before one or two digits is a
 * decimal comma ("164,5" and "164,50" are 164.5, so 164 alone isn't in them); "164,166" stays two numbers.
 */
const NUMBER_WORD = /(\$\s*|(?<![\w.])-)?(\d+(?:\.\d+|,\d{1,2}(?!\d))?)(?:\s*-?\s*([a-z%]+))?/gi;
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

/** The owner's current logical day (4am rollover) in their saved timezone. Throws if settings can't be read. */
export async function ownerToday(db: ConnectorDb, now: Date): Promise<string> {
  const { data, error } = await db.from("settings").select("timezone").eq("id", 1).single();
  if (error || !data) throw new Error("couldn't read settings");
  return logicalDateIn(data.timezone, now);
}

const inRange = (lb: number) => lb >= LIMITS.weightMin && lb <= LIMITS.weightMax;
const lb1 = (v: unknown) => `${Number(v).toFixed(1)} lb`;

const refused = (reason: string, code: string): ToolOutcome => ({ status: "refused", reason, code });

export const logWeightTool: ConnectorTool = {
  name: "log_weight",
  title: "Log weight",
  description:
    "Log the owner's body weight from a weigh-in to TALOS. Pass the number exactly as the owner wrote it and their exact words as source_text. " +
    "It goes on today (the day rolls over at 4am) unless the owner named a day: then pass date, YYYY-MM-DD, today or up to 7 days back; older weights are logged in the TALOS Weight tab. " +
    "A second weight today replaces the first (Undo restores it). For 2 to 7 days back, or a past day that already has a weight, it asks first (showing the saved weight): " +
    "call again with confirmed true and the question's confirm_token only if the owner says yes; a yes replaces the saved weight (Undo restores it). " +
    "Returns saved with a receipt, needs_input with a question to ask, or refused with the reason. " +
    "Not for lifting weights or food.",
  annotations: { readOnlyHint: false, destructiveHint: true },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["value", "source_text"],
    properties: {
      value: { type: "number", description: "The weight number the owner typed, unchanged." },
      unit: { type: "string", enum: ["lb", "kg"], description: "Only if the owner said it. Defaults to lb, the unit TALOS keeps weights in." },
      date: { type: "string", description: "YYYY-MM-DD by the 4am logical day, only when the owner named a day ('yesterday', 'on Monday'): today or up to 7 days back. Leave out for today." },
      confirmed: { type: "boolean", description: "True only after the owner said yes to a question this tool asked." },
      confirm_token: CONFIRM_TOKEN_PROP,
      source_text: { type: "string", description: "The owner's message, copied exactly." },
    },
  },

  async run(db, input, { now }) {
    const text = input.source_text;
    if (typeof text !== "string" || !text.trim()) return refused("source_text (the owner's exact words) is required.", "invalid_input");

    const value = input.value;
    if (value == null) return { status: "needs_input", question: "What weight should I log?" };
    if (typeof value !== "number" || !Number.isFinite(value)) return refused("value must be a number.", "invalid_input");
    // Chat's check (typed), or the connector's reading of the same words, which also knows a decimal comma ("164,5").
    const tokens = readNumbers(text);
    if (!typed(value, text) && !tokens.some((t) => t.n === value)) return refused(`${value} isn't a number in the owner's message, so nothing was saved.`, "not_in_source");

    if (input.unit != null && input.unit !== "lb" && input.unit !== "kg") return refused("unit must be lb or kg.", "invalid_input");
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

    const today = await ownerToday(db, now);
    const date = logDay(input.date, today, "Weight");
    if (isOutcome(date)) return date;
    const conflict = dateConflict(date, text);
    if (conflict) return conflict;

    // A past day asks before it writes: 2 to 7 days back always, and any past day that already has
    // a weight, showing it. The token covers the day, the weight and the row it would replace.
    let had: { id: string; weight_lb: number } | undefined;
    if (date < today) {
      const { data, error } = await db.from("weights").select("id, weight_lb").eq("logical_date", date).is("deleted_at", null).limit(1);
      if (error) throw new Error("couldn't read weights");
      had = (data ?? [])[0] as typeof had;
      if (had && Number(had.weight_lb) === weightLb) {
        return saved({ ...had, logical_date: date }, null, `${lb1(had.weight_lb)} was already logged for ${fmtDay(date)}; nothing changed.`, null);
      }
      const lead = pastDayLead(date, today);
      const question = had
        ? `${lead ? `${lead} ` : ""}${fmtDay(date)} already has ${lb1(had.weight_lb)}. Replace it with ${lb1(weightLb)}?`
        : lead ? `${lead} Log ${lb1(weightLb)} for ${fmtDay(date)}?` : null;
      const gate = confirmGate(input, "log_weight", question, { date, weight_lb: weightLb, replaces: had?.id ?? null }, `Log ${lb1(weightLb)} for ${fmtDay(date)}?`);
      if (gate) return gate;
    }

    const first = await saveWeight(db, { date, weight_lb: weightLb, note: null }, WEIGHT_TOOL);
    if (!first) throw new Error("save_weight failed");
    if (first.status === "saved" && first.row) {
      return saved(first.row, first.action_id ?? null, `Saved weight ${lb1(first.row.weight_lb)} for ${fmtDay(String(first.row.logical_date))}.`, null);
    }
    if (first.status !== "conflict" || !first.existing) throw new Error(`save_weight returned ${first.status}`);

    // The day already has a weight: replace it as an edit. The note stays, as chat's Update does when none is given.
    const e = first.existing;
    // On a past day, only the weight the owner was shown (and said yes to replacing) is replaced.
    if (date < today && e.id !== had?.id) {
      return refused(`A weight for ${fmtDay(date)} was saved meanwhile (${lb1(e.weight_lb)}), so nothing was saved. Ask again.`, "conflict");
    }
    // The same value again (a retry, or the owner repeating it): nothing is written, and the receipt
    // offers no Undo, since this request made no write of its own (the row's last action may be chat's
    // entry, or an undo). undo_last 'last' still reaches whatever write is there.
    if (Number(e.weight_lb) === weightLb) {
      return saved(e, null, `${lb1(e.weight_lb)} was already logged for ${fmtDay(date)}; nothing changed.`, null);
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
