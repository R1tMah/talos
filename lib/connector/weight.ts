// log_weight for the MCP connector (spec 5.1). Same checks and the same database
// functions as chat's log_weight: the number must be one the owner typed, the range is
// chat's (lib/validate.ts LIMITS), and the write goes through save_weight / update_weight.
// Two differences, decided for the connector: a weight always goes on today, and a second
// weight on the same logical day replaces the first without asking, logged as an edit so
// Undo brings the old value back.

import { replaceWeight, saveWeight, typed } from "@/lib/agent/tools";
import { fmtDay, logicalDateIn } from "@/lib/date";
import { LIMITS } from "@/lib/validate";
import type { ConnectorDb, ConnectorTool, ToolOutcome } from "./types";

/** Who the actions log records as the writer, so connector writes can be told from chat's. */
export const WEIGHT_TOOL = "mcp:log_weight";

const KG_PER_LB = 0.45359237;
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

// ---- Which day ------------------------------------------------------------------------
// One rule, decided for v1: a weight always goes on the owner's current logical day (the
// day rolls over at 4am). Weights for other days are logged from the Weight tab.

/** The owner's current logical day (4am rollover) in their saved timezone. Throws if settings can't be read. */
export async function ownerToday(db: ConnectorDb, now: Date): Promise<string> {
  const { data, error } = await db.from("settings").select("timezone").eq("id", 1).single();
  if (error || !data) throw new Error("couldn't read settings");
  return logicalDateIn(data.timezone, now);
}

const toLb = (value: number, unit: "lb" | "kg") => (unit === "kg" ? Math.round((value / KG_PER_LB) * 10) / 10 : value);
const inRange = (lb: number) => lb >= LIMITS.weightMin && lb <= LIMITS.weightMax;
const lb1 = (v: unknown) => `${Number(v).toFixed(1)} lb`;

const refused = (reason: string, code: string): ToolOutcome => ({ status: "refused", reason, code });

export const logWeightTool: ConnectorTool = {
  name: "log_weight",
  title: "Log weight",
  description:
    "Log the owner's body weight from a weigh-in to TALOS. Pass the number exactly as the owner wrote it and their exact words as source_text. " +
    "It always goes on today (the day rolls over at 4am); weights for other days are logged in the TALOS Weight tab. A second weight for the same day replaces the first (Undo restores it). Returns saved with a receipt, needs_input with a question to ask, or refused with the reason. " +
    "Not for lifting weights or food.",
  annotations: { readOnlyHint: false, destructiveHint: true },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["value", "source_text"],
    properties: {
      value: { type: "number", description: "The weight number the owner typed, unchanged." },
      unit: { type: "string", enum: ["lb", "kg"], description: "Only if the owner said it. Defaults to lb, the unit TALOS keeps weights in." },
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

    const date = await ownerToday(db, now);

    const first = await saveWeight(db, { date, weight_lb: weightLb, note: null }, WEIGHT_TOOL);
    if (!first) throw new Error("save_weight failed");
    if (first.status === "saved" && first.row) {
      return saved(first.row, first.action_id ?? null, `Saved weight ${lb1(first.row.weight_lb)} for ${fmtDay(String(first.row.logical_date))}.`, null);
    }
    if (first.status !== "conflict" || !first.existing) throw new Error(`save_weight returned ${first.status}`);

    // The day already has a weight: replace it as an edit. The note stays, as chat's Update does when none is given.
    const e = first.existing;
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
