export type ImportField = "company" | "position" | "date" | "status" | "link";

/** Which column (by index) holds each field; null when none does. */
export type ImportColumns = Record<ImportField, number | null>;

// In this order, so "Job title" is taken as the position before "Job" could be read as
// anything else, and "Date applied" as the date before "applied" could be the status.
const HINTS: [ImportField, RegExp][] = [
  ["date", /date|^applied( on)?$|^when$/],
  ["link", /link|url|posting|website/],
  ["status", /status|stage|result|outcome/],
  ["company", /company|employer|organi[sz]ation|^org$|firm/],
  ["position", /position|role|title|^job$/],
];

/**
 * A first guess at which column is which, from the header names. Only a default: the import
 * sheet shows it for the person to confirm or change. A column is guessed for one field at most.
 */
export function guessImportColumns(header: readonly string[]): ImportColumns {
  const out: ImportColumns = { company: null, position: null, date: null, status: null, link: null };
  const taken = new Set<number>();
  for (const [field, re] of HINTS) {
    const i = header.findIndex((h, j) => !taken.has(j) && re.test(h.trim().toLowerCase()));
    if (i >= 0) (out[field] = i), taken.add(i);
  }
  return out;
}
