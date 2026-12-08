// Spending tracking: what the owner spends, by hand or from chat, out of curiosity.
// Separate from the bank (lib/finances.ts). Pure: the Supabase side is lib/spendingData.ts.

import { keyedName, liveMatch, liveNames, startingRows, type ListRow } from "./ownerLists";

/**
 * The starting categories, by key (spend_categories.key). The owner can rename or remove
 * them and add their own; code that maps to one (bank imports, guesses, a priced meal) goes
 * by key, so it follows a rename. Other is the fallback and can't be renamed or removed.
 */
export const DEFAULT_SPEND_CATEGORIES = {
  food: "Food & drink", groceries: "Groceries", transport: "Transport", shopping: "Shopping",
  entertainment: "Entertainment", school: "School", health: "Health", other: "Other",
} as const;
export type SpendKey = keyof typeof DEFAULT_SPEND_CATEGORIES;
/** A category's name, as spending and saved spendings store it. */
export type SpendCategory = string;

/** A row of spend_categories. */
export type SpendCategoryRow = ListRow;

export interface Spend {
  id: string;
  date: string;
  time: string; // entry time, for ordering within a day
  amount: number;
  what: string;
  category: SpendCategory;
  note: string | null;
  /** The checking transaction it was added from (Finances > Accounts), if any. */
  txnId?: string | null;
}

/** The starting list, for code that has no loaded one (and the seed's order). */
export const DEFAULT_CATEGORY_ROWS: SpendCategoryRow[] = startingRows(DEFAULT_SPEND_CATEGORIES);

export const liveCategories = liveNames;

/** The owner's name for a starting category: the live one with that key, else Other. */
export const categoryFor = (list: SpendCategoryRow[], key: SpendKey): SpendCategory => keyedName(list, key) ?? "Other";

/** A stored category as shown and totalled: itself when it's in the list (live or removed), else Other. */
export const shownCategory = (list: SpendCategoryRow[], name: string): SpendCategory => (list.some((c) => c.name === name) ? name : "Other");

/** A category chat or the connector named: the live one it matches, ignoring case and spaces, or null. */
export const liveCategory = liveMatch;

/**
 * A spending category for a bank transaction's category ("Food and drink", from Plaid),
 * for prefilling the form. Only clear matches; anything else is Other, and the owner can change it.
 */
export function spendCategoryFor(bank: string | null | undefined, list: SpendCategoryRow[] = DEFAULT_CATEGORY_ROWS): SpendCategory {
  return categoryFor(list, bankKey(bank));
}

function bankKey(bank: string | null | undefined): SpendKey {
  const b = (bank ?? "").toLowerCase();
  if (/grocer/.test(b)) return "groceries";
  if (/food|drink|restaurant|coffee/.test(b)) return "food";
  if (/transport|travel|gas|uber|lyft|transit/.test(b)) return "transport";
  if (/entertainment/.test(b)) return "entertainment";
  if (/medical|health|personal care|pharmac/.test(b)) return "health";
  if (/education|school|tuition/.test(b)) return "school";
  if (/merchandise|shopping/.test(b)) return "shopping";
  return "other";
}

/** Where tracking starts by default: nothing earlier counts, in either the month or the rolling view. The owner can change it. */
export const SPENDING_SINCE = "2026-10-25";

/** The window Spending counts over (settings.spending_since and spending_rolling_days). */
export interface SpendingWindow {
  /** Nothing earlier counts. */
  since: string;
  /** The rolling view is the last this-many days, today included. */
  days: number;
}

/** Why a window can't be saved (the database's rules, said in the form), or null. */
export function windowProblem(since: unknown, days: unknown): string | null {
  if (typeof since !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(since)) return "Pick the day Spending starts counting from.";
  if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > 365) return "The rolling view is 1 to 365 days.";
  return null;
}

const cents = (n: number) => Math.round(n * 100) / 100;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-10" for a date. */
export const monthOf = (date: string) => date.slice(0, 7);
/** "October 2026". */
export const monthLabel = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
/** The month before or after ("2026-01" back one is "2025-12"). */
export function shiftMonth(month: string, by: number) {
  const m = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + by;
  return `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}`;
}
const daysIn = (month: string) => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
/** Days from `from` through `to`, both included. */
const dayCount = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;

/**
 * A month's spending from `since` on: the total, entries, an average per day so far (whole
 * month once it's over; days elapsed when it's the current month; both counted from `since`
 * in the month tracking began), and categories largest first.
 */
export function monthSummary(all: Spend[], month: string, today: string, since = SPENDING_SINCE, order: readonly string[] = DEFAULT_ORDER) {
  const first = `${month}-01`;
  const start = first < since ? since : first;
  const end = month === monthOf(today) ? today : month < monthOf(today) ? `${month}-${String(daysIn(month)).padStart(2, "0")}` : "";
  const days = end && end >= start ? dayCount(start, end) : 0;
  return summarize(all.filter((s) => monthOf(s.date) === month && s.date >= since), days, order);
}

/** The rolling view's length by default. */
export const ROLLING_DAYS = 30;

export const DEFAULT_WINDOW: SpendingWindow = { since: SPENDING_SINCE, days: ROLLING_DAYS };

/** The first day of the rolling window that ends today ("last 30 days" includes today), never before `since`. */
export function rollingStart(today: string, days = ROLLING_DAYS, since = SPENDING_SINCE) {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (days - 1));
  const from = d.toISOString().slice(0, 10);
  return from < since ? since : from;
}

/**
 * The last `days` days through today, whatever months they span, starting no earlier than
 * `since`. Per day is over the days actually in the window (1 on the first day, `days` once full).
 */
export function rollingSummary(all: Spend[], today: string, days = ROLLING_DAYS, since = SPENDING_SINCE, order: readonly string[] = DEFAULT_ORDER) {
  const from = rollingStart(today, days, since);
  const span = from > today ? 0 : dayCount(from, today);
  return { from, days: span, ...summarize(all.filter((s) => s.date >= from && s.date <= today), span, order) };
}

const DEFAULT_ORDER: readonly string[] = Object.values(DEFAULT_SPEND_CATEGORIES);

/** Categories largest first; equal amounts in `order` (the owner's), any not in it last. */
function summarize(rows: Spend[], days: number, order: readonly string[]) {
  const total = cents(rows.reduce((a, s) => a + s.amount, 0));
  const by = new Map<SpendCategory, number>();
  for (const s of rows) by.set(s.category, (by.get(s.category) ?? 0) + s.amount);
  const rank = (c: string) => (order.includes(c) ? order.indexOf(c) : order.length);
  const categories = [...by]
    .map(([category, amount]) => ({ category, amount: cents(amount), share: total ? amount / total : 0 }))
    .sort((a, b) => b.amount - a.amount || rank(a.category) - rank(b.category));
  return { rows, total, count: rows.length, perDay: days ? cents(total / days) : null, categories };
}
