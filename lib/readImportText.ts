import { csvParse } from "./csvParse";

export const IMPORT_MAX_BYTES = 1024 * 1024;
// import_applications refuses more in one call.
export const IMPORT_MAX_ROWS = 5000;

/**
 * Pasted or uploaded spreadsheet text as a header and data rows, or why it can't be imported:
 * over 1 MB, over 5,000 data rows, or no data rows under the header.
 */
export function readImportText(text: string): { header: string[]; rows: string[][] } | { error: string } {
  if (new TextEncoder().encode(text).length > IMPORT_MAX_BYTES) return { error: "That's over 1 MB. Split it into smaller files." };
  const [header, ...rows] = csvParse(text);
  if (!header) return { error: "There's nothing to read." };
  if (!rows.length) return { error: "Only a header row: there are no applications under it." };
  if (rows.length > IMPORT_MAX_ROWS) return { error: `That's ${rows.length.toLocaleString("en-US")} rows; at most 5,000 at a time. Split it into smaller files.` };
  return { header: header.map((h) => h.trim()), rows };
}
