// Weigh-ins pasted from a notes app, one per line: "3/23 195.1", "3/28: 195.5 lbs",
// "Mon 3/30 - 194.2 (after the trip)", "March 31, 2026: 193.8", "2026-04-01 193.4".
// Anything else (week averages, headings, free text) is reported back, never guessed at.

export interface NoteWeighIn {
  date: string; // YYYY-MM-DD
  lb: number;
  note?: string;
  line: number; // 1-based, in the pasted text
}

export interface SkippedLine {
  line: number;
  text: string;
  reason: string;
}

export interface ParsedWeightNotes {
  entries: NoteWeighIn[]; // in the order they were written
  skipped: SkippedLine[];
  /** Some dates had no year, so one was worked out (see `latestYear`). */
  yearGuessed: boolean;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const DOW = "(?:(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day|nesday|sday|urday)?\\.?,?\\s+)?";

// The date at the start of a line, in the forms people type in notes. "6:18" is a slip for 6/18.
const DATE_FORMS: { re: RegExp; parts: (m: RegExpExecArray) => [number | null, number, number] }[] = [
  { re: /^(\d{4})-(\d{1,2})-(\d{1,2})/, parts: (m) => [+m[1], +m[2], +m[3]] },
  { re: /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4}|\d{2})(?!\d)/, parts: (m) => [fullYear(m[3]), +m[1], +m[2]] },
  { re: /^(\d{1,2})[/\-:](\d{1,2})(?![\d/])/, parts: (m) => [null, +m[1], +m[2]] },
  { re: new RegExp(`^${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?(?!\\d)`, "i"), parts: (m) => [m[3] ? +m[3] : null, monthOf(m[1]), +m[2]] },
  { re: new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH}(?:,?\\s+(\\d{4}))?(?!\\d)`, "i"), parts: (m) => [m[3] ? +m[3] : null, monthOf(m[2]), +m[1]] },
];

// What follows the date: a separator, the weight, an optional unit, then an optional note.
const WEIGHT = /^[\s:;,\-–—=]*(\d{2,3}(?:\.\d{1,2})?)\s*(lbs?|pounds?|kgs?|kilos?)?\.?(?![\d.])\s*(.*)$/i;

const fullYear = (y: string) => (y.length === 2 ? 2000 + +y : +y);
const monthOf = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const md = (m: number, d: number) => m * 100 + d;
// Going from `a` to `b` crosses New Year only when it jumps back more than about half a year;
// a smaller step back is a line written out of order (or a typo), so it stays in the same year.
const doy = (r: { month: number; day: number }) => (r.month - 1) * 31 + r.day;
const wraps = (a: { month: number; day: number }, b: { month: number; day: number }) => doy(a) - doy(b) > 183;

interface Raw { year: number | null; month: number; day: number; lb: number; note?: string; line: number }

function readLine(text: string): Omit<Raw, "line"> | string | null {
  const s = text.trim().replace(/^(?:[-*•·>]|\d+[.)](?=\s))\s*/, "");
  const dow = new RegExp(`^${DOW}`, "i").exec(s);
  const rest = s.slice(dow?.[0].length ?? 0);
  for (const f of DATE_FORMS) {
    const m = f.re.exec(rest);
    if (!m) continue;
    const [year, month, day] = f.parts(m);
    if (month < 1 || month > 12 || day < 1 || day > (year ? daysIn(year, month) : daysIn(2024, month))) return "That date doesn't exist";
    if (year !== null && (year < 1990 || year > 2100)) return "That year looks like a typo";
    const w = WEIGHT.exec(rest.slice(m[0].length));
    if (!w) return "No weight after the date";
    const kg = /^k/i.test(w[2] ?? "");
    const lb = kg ? Math.round(+w[1] * 2.20462 * 10) / 10 : Math.round(+w[1] * 10) / 10;
    if (lb < 60 || lb > 700) return `${w[1]} doesn't look like a weight`;
    const note = w[3].replace(/^[\s\-–—:;,]+/, "").replace(/^\((.*)\)$/, "$1").trim();
    return { year, month, day, lb, note: note || undefined };
  }
  return null;
}

/**
 * Reads weigh-ins out of pasted notes. Dates without a year are placed by the order they were
 * written: the newest weigh-in falls in `latestYear` (by default the latest year that keeps it
 * on or before `today`), and the year steps back each time the dates wrap past New Year.
 * Notes written newest first work too. A day written twice keeps its first line.
 */
export function parseWeightNotes(text: string, opts: { today: string; latestYear?: number }): ParsedWeightNotes {
  const raws: Raw[] = [];
  const skipped: SkippedLine[] = [];
  text.split(/\r?\n/).forEach((t, i) => {
    if (!t.trim()) return;
    const r = readLine(t);
    if (r && typeof r === "object") raws.push({ ...r, line: i + 1 });
    else skipped.push({ line: i + 1, text: t.trim(), reason: r ?? "Not a date and a weight" });
  });

  // Oldest first unless the month-days mostly go down.
  let up = 0;
  let down = 0;
  for (let i = 1; i < raws.length; i++) {
    const a = md(raws[i - 1].month, raws[i - 1].day);
    const b = md(raws[i].month, raws[i].day);
    if (b > a) up++;
    else if (b < a) down++;
  }
  const chrono = down > up ? [...raws].reverse() : raws;

  // A written year anchors the yearless dates after it, stepping forward at each New Year.
  // Before the first written year, or when told the latest year, walk back from the newest.
  const years = new Array<number>(chrono.length);
  const anchor = opts.latestYear === undefined ? chrono.findIndex((r) => r.year !== null) : -1;
  if (anchor >= 0) {
    for (let i = anchor; i < chrono.length; i++) {
      const r = chrono[i];
      const prev = chrono[i - 1];
      years[i] = r.year ?? (i > anchor && wraps(prev, r) ? years[i - 1] + 1 : years[i - 1]);
    }
  }
  const [ty, tm, td] = opts.today.split("-").map(Number);
  const newest = chrono.at(-1);
  let year = opts.latestYear ?? (newest && md(newest.month, newest.day) > md(tm, td) ? ty - 1 : ty);
  for (let i = (anchor >= 0 ? anchor : chrono.length) - 1; i >= 0; i--) {
    const r = chrono[i];
    const next = chrono[i + 1];
    if (r.year !== null) year = r.year;
    else if (next && wraps(r, next)) year = years[i + 1] - 1;
    else if (next) year = years[i + 1];
    years[i] = year;
  }

  const lineText = (n: number) => text.split(/\r?\n/)[n - 1].trim();
  const dates = new Map<Raw, string>();
  chrono.forEach((r, i) => {
    if (r.day > daysIn(years[i], r.month)) skipped.push({ line: r.line, text: lineText(r.line), reason: `${years[i]} has no Feb 29` });
    else dates.set(r, iso(years[i], r.month, r.day));
  });

  const firstLine = new Map<string, number>();
  const entries: NoteWeighIn[] = [];
  for (const r of raws) {
    const date = dates.get(r);
    if (!date) continue;
    const seen = firstLine.get(date);
    if (seen !== undefined) {
      skipped.push({ line: r.line, text: lineText(r.line), reason: `Same day as line ${seen}` });
      continue;
    }
    firstLine.set(date, r.line);
    entries.push({ date, lb: r.lb, ...(r.note ? { note: r.note } : {}), line: r.line });
  }
  skipped.sort((a, b) => a.line - b.line);
  return { entries, skipped, yearGuessed: raws.some((r) => r.year === null) };
}
