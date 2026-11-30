// Argument helpers shared by the connector's recruiting, LeetCode and interview tools
// (slice 3). Each returns the checked value or a ToolOutcome saying what's wrong.

import { addDays, fmtDay, logicalDateIn } from "@/lib/date";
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
 * the text around it mustn't continue the word or number ("10" isn't in "100", "OA" isn't in "GOAT").
 */
export function ownWords(s: string, text: string): string | null {
  const want = s.trim();
  if (!want) return null;
  const hay = text.toLowerCase();
  const needle = want.toLowerCase();
  const word = /[\p{L}\p{N}]/u;
  for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + 1)) {
    const before = text[i - 1] ?? "";
    const after = text[i + want.length] ?? "";
    if (word.test(want[0]) && word.test(before)) continue;
    if (word.test(want[want.length - 1]) && word.test(after)) continue;
    return text.slice(i, i + want.length);
  }
  return null;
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

export const isOutcome = (v: unknown): v is ToolOutcome => typeof v === "object" && v !== null && "status" in v;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** An id passed back from an option: a uuid, or null when left out. "bad" when it's there but isn't one. */
export function idArg(v: unknown): string | null | "bad" {
  if (v === undefined || v === null || v === "") return null;
  return typeof v === "string" && UUID.test(v) ? v : "bad";
}
