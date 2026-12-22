import type { JournalImportEntry } from "./JournalImportEntry";

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
// "## 2025-03-04", "## 2025-03-04 21:15", "# 2025-03-04 — Title", "### 2025-03-04 9:05 - Title"
const HEADING = /^#{1,3}[ \t]+(\d{4}-\d{2}-\d{2})(?:[ \t]+(\d{1,2}):(\d{2}))?(?:[ \t]*(?:[—–:]|[ \t]-)[ \t]*(.*?))?[ \t]*$/;
// A timestamp is only kept "exactly" when it says which instant it is.
const ZONED = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

const realDate = (s: string) => {
  const m = DATE.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
};

/**
 * Reads a journal archive, by its first character:
 *
 * - JSON (`[` or `{`): an array of `{ date, title?, body, created_at? }`, or `{ entries: [...] }`.
 *   `date` is YYYY-MM-DD. `created_at`, when given, must carry its offset (or Z).
 * - Otherwise Markdown or plain text: each entry starts with a heading line `# `, `## ` or
 *   `### ` then the date, an optional 24-hour time (taken as this device's local time), and an
 *   optional title after a dash or colon. Everything up to the next such heading is the body.
 *   Other headings are part of the body.
 *
 * Bodies are kept exactly, except the blank lines between a heading and its text, and after the
 * text, which belong to the layout. Any problem is reported, and nothing should be imported
 * until there are none.
 */
export function parseJournalArchive(text: string): { entries: JournalImportEntry[]; errors: string[] } {
  const start = text.trimStart()[0];
  return start === "[" || start === "{" ? parseJson(text) : parseMarkdown(text);
}

function parseJson(text: string) {
  const errors: string[] = [];
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { entries: [], errors: ["This isn't valid JSON."] };
  }
  const list = Array.isArray(data) ? data : (data as { entries?: unknown })?.entries;
  if (!Array.isArray(list)) return { entries: [], errors: ["Expected a list of entries, or { \"entries\": [...] }."] };
  const entries: JournalImportEntry[] = [];
  list.forEach((raw: unknown, i) => {
    const at = `Entry ${i + 1}`;
    const r = (raw ?? {}) as Record<string, unknown>;
    if (typeof raw !== "object" || Array.isArray(raw) || raw === null) return void errors.push(`${at} isn't an object.`);
    if (typeof r.date !== "string" || !realDate(r.date)) return void errors.push(`${at}: "date" must be a YYYY-MM-DD date.`);
    if (r.title != null && typeof r.title !== "string") return void errors.push(`${at}: "title" must be text.`);
    if (typeof r.body !== "string") return void errors.push(`${at}: "body" must be text.`);
    if (r.created_at != null && (typeof r.created_at !== "string" || !ZONED.test(r.created_at) || Number.isNaN(Date.parse(r.created_at)))) {
      return void errors.push(`${at}: "created_at" must be a timestamp with its time zone, like 2025-03-04T21:15:00-05:00.`);
    }
    const title = (r.title as string | null | undefined)?.trim() || null;
    if (!title && !r.body.trim()) return void errors.push(`${at} (${r.date}) is empty.`);
    entries.push({ date: r.date, title, body: r.body, created_at: (r.created_at as string | null | undefined) ?? null });
  });
  if (!list.length) errors.push("The file has no entries.");
  return { entries, errors };
}

function parseMarkdown(text: string) {
  const errors: string[] = [];
  const entries: JournalImportEntry[] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let current: { entry: JournalImportEntry; line: number; body: string[] } | null = null;

  const finish = () => {
    if (!current) return;
    const body = current.body;
    while (body.length && !body[0].trim()) body.shift();
    while (body.length && !body.at(-1)!.trim()) body.pop();
    current.entry.body = body.join("\n");
    if (!current.entry.title && !current.entry.body.trim()) errors.push(`Line ${current.line} (${current.entry.date}) has no text.`);
    else entries.push(current.entry);
  };

  lines.forEach((line, i) => {
    const m = HEADING.exec(line);
    if (!m) {
      if (current) current.body.push(line);
      else if (line.trim()) errors.push(`Line ${i + 1} comes before the first dated heading (like "## 2025-03-04").`);
      return;
    }
    finish();
    const [, date, hour, minute, title] = m;
    current = null;
    if (!realDate(date)) return void errors.push(`Line ${i + 1}: ${date} isn't a date.`);
    let created_at: string | null = null;
    if (hour !== undefined) {
      if (+hour > 23 || +minute > 59) return void errors.push(`Line ${i + 1}: ${hour}:${minute} isn't a time.`);
      created_at = new Date(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), +hour, +minute).toISOString();
    }
    current = { entry: { date, title: title?.trim() || null, body: "", created_at }, line: i + 1, body: [] };
  });
  finish();
  if (!entries.length && !errors.length) errors.push("No dated headings found (like \"## 2025-03-04\").");
  return { entries, errors };
}
