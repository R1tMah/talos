import { addDays } from "@/lib/date";
import { MONTH_NAMES } from "./MONTH_NAMES";

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** "YYYY-MM-DD" when that day exists (no Feb 30), else null. */
function realDate(y: number, mo: number, d: number): string | null {
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** `n` calendar months on, clamped to the month's last day (Jan 31 + 1 month = Feb 28). */
function addMonths(s: string, n: number): string {
  const [y, mo, d] = s.split("-").map(Number);
  const first = new Date(y, mo - 1 + n, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return realDate(first.getFullYear(), first.getMonth() + 1, Math.min(d, last))!;
}

/**
 * A due date from the owner's own words, worked out by code (the model never computes
 * dates): "today", "tomorrow", "in 3 days", "friday" (the next one), "11/1", "Nov 1".
 * Anything else is null, never a guess.
 */
export function dueFrom(text: string | null, today: string): string | null {
  const t = (text ?? "").trim().toLowerCase();
  if (!t) return null;
  if (/\btoday\b|\btonight\b/.test(t)) return today;
  if (/\btomorrow\b/.test(t)) return addDays(today, 1);
  let m = t.match(/\bin\s+(\d+)\s+days?\b/);
  if (m) return addDays(today, Number(m[1]));
  m = t.match(/\bin\s+(\d+)\s+weeks?\b/);
  if (m) return addDays(today, 7 * Number(m[1]));
  // Far-off dates, for long-term reminders: "in 6 months", "in 2 years", "2027-03-01",
  // "3/1/2027", "Mar 1, 2027", "March 2027" (the 1st). A day that doesn't exist is null.
  m = t.match(/\bin\s+(\d+)\s+(months?|years?)\b/);
  if (m) return addMonths(today, Number(m[1]) * (m[2].startsWith("y") ? 12 : 1));
  m = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) return realDate(Number(m[1]), Number(m[2]), Number(m[3]));
  m = t.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/);
  if (m) return realDate(Number(m[3].length === 2 ? `20${m[3]}` : m[3]), Number(m[1]), Number(m[2]));
  m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/);
  if (m) return realDate(Number(m[3]), MONTH_NAMES.indexOf(m[1]) + 1, Number(m[2]));
  m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(\d{4})\b/);
  if (m) return realDate(Number(m[2]), MONTH_NAMES.indexOf(m[1]) + 1, 1);
  const wd = WEEKDAYS.findIndex((d) => new RegExp(`\\b${d.slice(0, 3)}(${d.slice(3)})?\\b`).test(t));
  if (wd >= 0) {
    const now = new Date(`${today}T12:00:00`).getDay();
    return addDays(today, ((wd - now + 7) % 7) || 7);
  }
  const year = Number(today.slice(0, 4));
  const iso = (mo: number, d: number) => {
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const date = `${year}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    // A date already past this year means next year's.
    return date < today ? `${year + 1}${date.slice(4)}` : date;
  };
  m = t.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  if (m) return iso(Number(m[1]), Number(m[2]));
  m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/);
  if (m) return iso(MONTH_NAMES.indexOf(m[1]) + 1, Number(m[2]));
  return null;
}
