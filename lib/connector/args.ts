// Argument helpers shared by the connector's recruiting, LeetCode and interview tools
// (slice 3). Each returns the checked value or a ToolOutcome saying what's wrong.

import { createHash } from "node:crypto";
import { addDays, fmtDay, fmtDow, logicalDateIn } from "@/lib/date";
import type { ConnectorDb, ToolOutcome } from "./types";

export const refused = (reason: string, code: string): ToolOutcome => ({ status: "refused", reason, code });
export const ask = (question: string, options?: string[]): ToolOutcome =>
  options ? { status: "needs_input", question, options } : { status: "needs_input", question };

/** What every read says for something TALOS has no record of: never blank, never zero. */
export const NONE = "none saved";

/** A non-empty trimmed string, or null when left out or blank. */
export function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** source_text, required on every write: the owner's exact words. */
export function sourceText(input: Record<string, unknown>): string | null {
  return typeof input.source_text === "string" && input.source_text.trim() ? input.source_text : null;
}

export const NO_SOURCE = refused("source_text (the owner's exact words) is required.", "invalid_input");

/**
 * The owner's own words for `s`: where it appears in `text` (ignoring case), copied from
 * `text` so their spelling is what's saved. When it starts or ends with a letter or digit,
 * the text around it mustn't continue the word or number: "10" isn't in "100", "OA" isn't in
 * "GOAT", and "5 min" isn't in "2.5 min" nor "600" in "508/600" or "508 / 600" (a number's
 * . , : / joins it to the digits beside it; a / also with spaces around it). Matched on
 * `text` itself, so the span copied is exactly theirs.
 */
export function ownWords(s: string, text: string): string | null {
  const want = s.trim();
  if (!want) return null;
  const word = /[\p{L}\p{N}]/u;
  const digit = /\p{N}/u;
  const joinedBefore = /\p{N}(?:[.,:/]|\s*\/\s*)$/u;
  const joinedAfter = /^(?:[.,:/]|\s*\/\s*)\p{N}/u;
  const esc = want.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const m of text.matchAll(new RegExp(esc, "giu"))) {
    const i = m.index!;
    const end = i + m[0].length;
    const before = text.slice(0, i);
    const after = text.slice(end);
    if (word.test(want[0]) && word.test(before.slice(-1))) continue;
    if (word.test(want[want.length - 1]) && word.test(after.slice(0, 1))) continue;
    if (digit.test(want[0]) && joinedBefore.test(before)) continue;
    if (digit.test(want[want.length - 1]) && joinedAfter.test(after)) continue;
    return m[0];
  }
  return null;
}

/**
 * Matching a saved name (company, problem title), one rule: equal to the owner's name after
 * trimming, ignoring case, compared here in code. The database filter is only a superset that
 * narrows the read: likePattern turns every character ilike or PostgREST could take as a
 * pattern (% _ * \) into _ (any one character), and sameName then keeps exact matches only.
 */
export const likePattern = (s: string) => s.trim().replace(/[\\%_*]/g, "_");
export const sameName = (a: unknown, b: string) => String(a ?? "").trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The days the owner wrote out: "2026-11-27" as the full date, "Nov 27" / "November 27th" (no
 * year) as "MM-DD". One rule: when there are any, the day a write saves to (passed, or today by
 * default) must be one of them, its year too when they wrote one, or the tool asks which day.
 * Relative days ("Friday") can't be checked this way; those rely on the range check and the
 * weekday echoed in the receipt.
 */
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
export function writtenDays(text: string): Set<string> {
  const out = new Set<string>();
  const pad = (n: number) => String(n).padStart(2, "0");
  for (const m of text.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)) out.add(m[0]);
  // A month's full name or its usual short form ("Dec", "Sept."), never another word that starts like one ("decided").
  const month = "(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)";
  for (const m of text.matchAll(new RegExp(`\\b${month}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4})\\b)?`, "gi"))) {
    const d = Number(m[2]);
    if (d < 1 || d > 31) continue;
    const md = `${pad(MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1)}-${pad(d)}`;
    // A year written after it ("November 15, 2026") counts, as an ISO date's does.
    out.add(m[3] ? `${m[3]}-${md}` : md);
  }
  return out;
}

/** The day a write would save to, when it contradicts a date the owner wrote out: the question to ask, else null. */
export function dateConflict(day: string, text: string): ToolOutcome | null {
  const said = writtenDays(text);
  if (!said.size || said.has(day) || said.has(day.slice(5))) return null;
  return ask(`The owner wrote ${[...said].join(", ")}, which isn't ${dayLabel(day)}. Which day was it? Pass it as the date (YYYY-MM-DD).`);
}

/** "YYYY-MM-DD" naming a day on the calendar (not 2026-02-30 or 2026-13-01). */
export function realDate(s: string): boolean {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const [y, mo, d] = m.slice(1).map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

/** The owner's current logical day (4am rollover) in their saved timezone. Throws if settings can't be read. */
export async function ownerDay(db: ConnectorDb, now: Date): Promise<{ today: string; timezone: string }> {
  const { data, error } = await db.from("settings").select("timezone").eq("id", 1).single();
  if (error || !data) throw new Error("couldn't read settings");
  return { today: logicalDateIn(data.timezone, now), timezone: data.timezone };
}

/**
 * A day argument: left out, today. Otherwise a real YYYY-MM-DD from `back` days before
 * today to `ahead` days after it. A relative day ("yesterday") can't be matched against the
 * owner's words, so the range is the check, and the receipt names the day so a wrong one shows.
 */
export function dayArg(v: unknown, today: string, back: number, ahead: number, name = "date"): string | ToolOutcome {
  if (v === undefined || v === null || v === "") return today;
  if (typeof v !== "string" || !realDate(v)) return refused(`${name} must be a real date as YYYY-MM-DD.`, "invalid_input");
  if (v < addDays(today, -back)) return refused(`${fmtDay(v)} is more than ${back} days ago, so nothing was saved.`, "out_of_range");
  if (v > addDays(today, ahead)) {
    return refused(ahead ? `${fmtDay(v)} is more than ${ahead} days ahead, so nothing was saved.` : `${fmtDay(v)} is after today, so nothing was saved.`, "out_of_range");
  }
  return v;
}

/**
 * The day log_weight, log_food and log_spending write to (the owner's decision): today when left
 * out, else today or one of the LOG_BACK days before it. Older days are entered in TALOS, on the
 * tab named by `tab`. A future day is refused.
 */
export const LOG_BACK = 7;
export function logDay(v: unknown, today: string, tab: string): string | ToolOutcome {
  if (typeof v === "string" && realDate(v) && v < addDays(today, -LOG_BACK)) {
    return refused(`${fmtDay(v)} is more than ${LOG_BACK} days ago, so nothing was saved. Log it in TALOS, on the ${tab} tab.`, "out_of_range");
  }
  return dayArg(v, today, LOG_BACK, 0);
}

/**
 * Today and yesterday write straight away; 2 to LOG_BACK days back needs the owner's yes. The
 * lead of that question names the day ("That's Thu, Dec 3, 5 days ago."), else null. Its date is
 * part of every write the token covers, so a yes for one day never logs to another.
 */
export function pastDayLead(date: string, today: string): string | null {
  if (date >= addDays(today, -1)) return null;
  const back = Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000);
  return `That's ${fmtDow(date)}, ${fmtDay(date)}, ${back} days ago.`;
}

/** How a receipt names a day it saved to, weekday first ("Fri Nov 27"), so a wrong day is easy to spot. */
export const dayLabel = (d: string) => `${fmtDow(d)} ${fmtDay(d)}`;

/**
 * Nothing was written (the value was already there): refused with code no_change, never saved,
 * so there's no receipt for "undo that" to mistake for this write.
 */
export const noChange = (reason: string): ToolOutcome => refused(`${reason} Nothing was written, so there's nothing of this to undo.`, "no_change");

export const isOutcome =(v: unknown): v is ToolOutcome => typeof v === "object" && v !== null && "status" in v;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** An id passed back from an option: a uuid, or null when left out. "bad" when it's there but isn't one. */
export function idArg(v: unknown): string | null | "bad" {
  if (v === undefined || v === null || v === "") return null;
  return typeof v === "string" && UUID.test(v) ? v : "bad";
}

/**
 * One rule for confirming, shared by every tool that asks the owner's yes. Everything to approve
 * goes into one question, which ends with a confirm_token: a short hash of the tool, the question's
 * exact text and the write it approves, resolved as the tool would make it now (every value sent to
 * the database: the day, the amounts, a saved item's numbers, the ids of the To apply entries it
 * closes and of the duplicate it names). A yes is confirmed true with that token passed back. Each
 * call recomputes the question and the write from the data as it is now, so a token that's missing
 * or doesn't match (what the save would do changed since the question) asks again, with the current
 * effects, and nothing is written. Null: nothing to ask, or this exact question was answered yes.
 *
 * `plain` is the write shown as a question with nothing special to approve ("Save Stripe SWE,
 * applied Mon Nov 30?"). A yes whose question has gone (the duplicate was removed meanwhile) is
 * never stretched over whatever the write has become: a call carrying a confirm_token when there's
 * nothing to ask is asked this plain question, so the owner sees the write as it is now.
 */
export const CONFIRM_TOKEN_PROP = {
  type: "string",
  description: "With confirmed true: the confirm_token from the end of the question the owner said yes to, copied exactly.",
} as const;

export function confirmToken(tool: string, question: string, write: unknown): string {
  return createHash("sha256").update(JSON.stringify([tool, question, write ?? null])).digest("hex").slice(0, 12);
}

export function confirmGate(
  input: Record<string, unknown>, tool: string, question: string | null, write: unknown, plain: string,
): ToolOutcome | null {
  if (!question && !str(input.confirm_token)) return null;
  question ??= plain;
  const token = confirmToken(tool, question, write);
  if (input.confirmed === true && input.confirm_token === token) return null;
  const lead = input.confirmed !== true
    ? ""
    : str(input.confirm_token)
      ? "What this would save changed since the question the owner answered, so nothing was saved. Ask again: "
      : "A yes needs the confirm_token of the question the owner answered, so nothing was saved. Ask again: ";
  return ask(`${lead}${question} [confirm_token ${token}]`);
}
