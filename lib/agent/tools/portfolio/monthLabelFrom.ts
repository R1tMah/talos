import { MONTH_NAMES } from "../reminders/MONTH_NAMES";

const MONTH_NAMES_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "february 2026", "Feb '26", "feb" (this year) -> "Feb 2026". Null if no month is named. */
export function monthLabelFrom(text: string | null, today: string): string | null {
  const t = (text ?? "").toLowerCase();
  const m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\b/);
  if (!m) return null;
  const y = t.match(/\b(20\d{2})\b/) ?? t.match(/['’](\d{2})\b/);
  const year = y ? (y[1].length === 2 ? `20${y[1]}` : y[1]) : today.slice(0, 4);
  return `${MONTH_NAMES_SHORT[MONTH_NAMES.indexOf(m[1])]} ${year}`;
}
