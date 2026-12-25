import { findCaptureDuplicates, type DuplicateMatch } from "./capture/findCaptureDuplicates";
import type { DuplicateCandidate } from "./capture/DuplicateCandidate";
import { normalizeCapture } from "./capture/normalizeCapture";
import type { ImportColumns } from "./guessImportColumns";
import { importDate } from "./importDate";
import { importKey } from "./importKey";
import { liveMatch, type ListRow } from "./ownerLists";

/** One data row as it will be imported, or why it's skipped. `line` is its row in the sheet (the header is 1). */
export interface ImportRow {
  line: number;
  company: string;
  position: string;
  date: string;
  /** The person's status as they name it, or null for their Applied status. */
  status: string | null;
  link: string | null;
  error: string | null;
  /**
   * A live application has this company and position as import_applications matches them
   * (any case, outer spaces): Skip all / Replace all decides what happens to it.
   */
  existing: boolean;
  /** What the row may duplicate by the capture rule (contract §3), best match first; null for none or a skipped row. */
  duplicate: DuplicateMatch | null;
}

export interface ImportPreview {
  rows: ImportRow[];
  /** The rows to send: those without an error. */
  ok: ImportRow[];
  skipped: number;
  /** How many of `ok` match a live application. */
  existing: number;
}

/**
 * Checks each data row the way import_applications will, so nothing is sent that it refuses.
 * Company, position and link go through the capture normalizer, as every other path's do. A bad
 * row is skipped, never repaired: a missing value, a date that isn't ISO or US M/D/YYYY, a
 * status the person doesn't have, a link that isn't a web address, or a row that repeats an
 * earlier one (same company and position) is reported and left out. Every good row is checked
 * against `candidates` (live applications and open to-apply rows) and flagged, never dropped.
 */
export function applicationsImport(
  rows: readonly string[][], columns: ImportColumns, statuses: readonly ListRow[], candidates: readonly DuplicateCandidate[],
): ImportPreview {
  const cell = (r: readonly string[], i: number | null) => (i == null ? "" : (r[i] ?? "").trim());
  const existingKeys = new Set(candidates.filter((c) => c.kind === "application").map((c) => importKey(c.company, c.position)));
  const seen = new Map<string, number>();
  const out = rows.map((r, i): ImportRow => {
    const line = i + 2;
    const company = cell(r, columns.company), position = cell(r, columns.position);
    const rawDate = cell(r, columns.date), rawStatus = cell(r, columns.status), rawLink = cell(r, columns.link);
    const date = importDate(rawDate);
    const status = rawStatus ? liveMatch(statuses, rawStatus) : null;
    const captured = normalizeCapture({ employer: company, role: position, url: rawLink }, "csv");
    const key = importKey(company, position);
    const earlier = company && position ? seen.get(key) : undefined;
    if (company && position && earlier === undefined) seen.set(key, line);
    const error =
      !company ? "No company"
      : !position ? "No position"
      : !rawDate ? "No applied date"
      : !date ? `Date “${rawDate}” isn't YYYY-MM-DD or M/D/YYYY`
      : rawStatus && !status ? `No status named “${rawStatus}”`
      : !captured.ok ? captured.error
      : earlier !== undefined ? `Repeats row ${earlier}`
      : null;
    const link = captured.ok ? captured.capture.url || null : rawLink || null;
    const duplicate = !error && captured.ok ? findCaptureDuplicates(captured.capture, candidates)[0] ?? null : null;
    return { line, company, position, date: date ?? rawDate, status, link, error, existing: !error && existingKeys.has(key), duplicate };
  });
  const ok = out.filter((r) => !r.error);
  return { rows: out, ok, skipped: out.length - ok.length, existing: ok.filter((r) => r.existing).length };
}
