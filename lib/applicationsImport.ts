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
  /** A live application already has this company and position. */
  existing: boolean;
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
 * A bad row is skipped, never repaired: a missing value, a date that isn't ISO or US M/D/YYYY,
 * a status the person doesn't have, a link that isn't http(s), or a row that repeats an earlier
 * one (same company and position) is reported and left out.
 */
export function applicationsImport(
  rows: readonly string[][], columns: ImportColumns, statuses: readonly ListRow[], existingKeys: ReadonlySet<string>,
): ImportPreview {
  const cell = (r: readonly string[], i: number | null) => (i == null ? "" : (r[i] ?? "").trim());
  const seen = new Map<string, number>();
  const out = rows.map((r, i): ImportRow => {
    const line = i + 2;
    const company = cell(r, columns.company), position = cell(r, columns.position);
    const rawDate = cell(r, columns.date), rawStatus = cell(r, columns.status), rawLink = cell(r, columns.link);
    const date = importDate(rawDate);
    const status = rawStatus ? liveMatch(statuses, rawStatus) : null;
    const key = importKey(company, position);
    const earlier = company && position ? seen.get(key) : undefined;
    if (company && position && earlier === undefined) seen.set(key, line);
    const error =
      !company ? "No company"
      : !position ? "No position"
      : !rawDate ? "No applied date"
      : !date ? `Date “${rawDate}” isn't YYYY-MM-DD or M/D/YYYY`
      : rawStatus && !status ? `No status named “${rawStatus}”`
      : rawLink.length > 2048 ? "Link is over 2,048 characters"
      : rawLink && !/^https?:\/\//i.test(rawLink) ? "Link doesn't start with http:// or https://"
      : earlier !== undefined ? `Repeats row ${earlier}`
      : null;
    return { line, company, position, date: date ?? rawDate, status, link: rawLink || null, error, existing: !error && existingKeys.has(key) };
  });
  const ok = out.filter((r) => !r.error);
  return { rows: out, ok, skipped: out.length - ok.length, existing: ok.filter((r) => r.existing).length };
}
