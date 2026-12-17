// The TALOS home cards and the rows each can show, named once. Settings > Home cards turns
// rows on and off per card (stored in public.home_cards); a card the owner hasn't touched
// shows its defaults, which are what each card showed before this was customizable.
// Archiving still decides whether a tab's rows can show at all. Pure: no React, no Supabase.

export interface CardRowDef {
  key: string;
  label: string; // in Settings: says what the row shows
  on: boolean; // shown by default
}

export interface CardDef {
  key: string;
  title: string;
  rows: CardRowDef[];
}

export const HOME_CARDS = [
  { key: "weight", title: "Weight", rows: [
    { key: "thisWeek", label: "This week's average", on: true },
    { key: "lastWeek", label: "Last week's average", on: true },
  ] },
  { key: "lifts", title: "Lifts", rows: [{ key: "last", label: "Last workout", on: true }] },
  { key: "nutrition", title: "Food log", rows: [
    { key: "target", label: "Calorie target", on: true },
    { key: "protein", label: "Protein vs target", on: true },
  ] },
  { key: "meals", title: "Saved meals", rows: [{ key: "count", label: "Saved meals", on: false }] },
  { key: "foods", title: "Foods", rows: [{ key: "count", label: "Foods", on: false }] },
  { key: "runs", title: "Runs", rows: [
    { key: "count", label: "Runs this week", on: true },
    { key: "last", label: "Last run", on: true },
  ] },
  { key: "applications", title: "Applications", rows: [{ key: "statuses", label: "Applications by status", on: true }] },
  { key: "callbacks", title: "Callbacks", rows: [
    { key: "oas", label: "Online assessments", on: true },
    { key: "recruiter", label: "Recruiter calls", on: true },
  ] },
  { key: "leetcode", title: "LeetCode", rows: [
    { key: "days", label: "Days this week", on: true },
    { key: "redo", label: "Redo queue", on: true },
  ] },
  { key: "sysdesign", title: "System Design", rows: [{ key: "last", label: "Last mock", on: true }] },
  { key: "aiassisted", title: "AI-Assisted", rows: [{ key: "last", label: "Last mock", on: true }] },
  { key: "behavioral", title: "Behavioral", rows: [
    { key: "mocks", label: "Mocks", on: true },
    { key: "last", label: "Last mock", on: true },
  ] },
  { key: "personal", title: "Personal", rows: [{ key: "last", label: "Last entry", on: true }] },
  { key: "journal", title: "Work", rows: [{ key: "last", label: "Last entry", on: true }] },
  { key: "content", title: "Content", rows: [{ key: "last", label: "Last entry", on: true }] },
  { key: "learning", title: "Learning", rows: [
    { key: "next", label: "Next lesson", on: true },
    { key: "active", label: "Active curriculums", on: true },
  ] },
  { key: "experiences", title: "Recommendations", rows: [
    { key: "latest", label: "Latest experience", on: true },
    { key: "done", label: "Experiences logged", on: true },
  ] },
  { key: "experiences-done", title: "Experiences", rows: [{ key: "latest", label: "Latest experience", on: true }] },
  { key: "chess", title: "Chess", rows: [
    { key: "rapid", label: "Rapid rating", on: true },
    { key: "blitz", label: "Blitz rating", on: true },
    { key: "rapidChange", label: "Rapid rating change today", on: true },
  ] },
  { key: "longterm", title: "Seasons", rows: [{ key: "current", label: "Current season", on: true }] },
  { key: "reminders", title: "Long-Term Reminders", rows: [{ key: "next", label: "Next one to show up", on: true }] },
  { key: "letters", title: "Sealed letters", rows: [{ key: "next", label: "Next to unlock", on: true }] },
  { key: "letters-opened", title: "Opened letters", rows: [{ key: "last", label: "Last one opened", on: true }] },
] as const satisfies readonly CardDef[];

export type HomeCard = (typeof HOME_CARDS)[number]["key"];
export const cardDef = (key: string): CardDef | undefined => (HOME_CARDS as readonly CardDef[]).find((c) => c.key === key);

/** The owner's picks: card key -> the row keys to show. A card that's missing uses its defaults. */
export type CardConfig = Partial<Record<string, string[]>>;

/** The row keys a card shows under this config. */
export function shownRows(card: string, config: CardConfig | null): Set<string> {
  const def = cardDef(card);
  const picked = config?.[card];
  if (picked) return new Set(picked);
  return new Set(def?.rows.filter((r) => r.on).map((r) => r.key) ?? []);
}

/** A row as the home page builds it: `key` from the registry, plus what StatCard needs. */
export interface KeyedRow<V> {
  key: string;
  label: string;
  value: V;
  /** Untouched card only: show this row even if it's off by default (a fallback, e.g. when another tab is archived). */
  fallback?: boolean;
}

/** The rows of `card` to show, with their keys. Customized cards show exactly what was picked. */
export function pickKeyedRows<V>(card: string, config: CardConfig | null, rows: KeyedRow<V>[]): KeyedRow<V>[] {
  const customized = !!config?.[card];
  const on = shownRows(card, config);
  return rows.filter((r) => on.has(r.key) || (!customized && r.fallback));
}

/** The rows of `card` to show, in the order given. Customized cards show exactly what was picked. */
export function pickRows<V>(card: string, config: CardConfig | null, rows: KeyedRow<V>[]): { label: string; value: V }[] {
  return pickKeyedRows(card, config, rows).map(({ label, value }) => ({ label, value }));
}

/** Only known rows, once each, in the registry's order: what gets saved. */
export function cleanPick(card: string, keys: string[]): string[] {
  const def = cardDef(card);
  return def ? def.rows.map((r) => r.key).filter((k) => keys.includes(k)) : [];
}

/**
 * Picks made on the old Recruiting card carry to the cards that came from it: its Applications
 * by status row to Applications, its OA and recruiter rows to Callbacks. A card the user already
 * customized keeps its own picks, and a card nobody touched stays untouched.
 */
export function inheritLegacyPicks(config: CardConfig | null): CardConfig | null {
  const old = config?.recruiting;
  if (!config || !old) return config;
  return {
    ...config,
    applications: config.applications ?? old.filter((k) => k === "statuses"),
    callbacks: config.callbacks ?? old.filter((k) => k === "oas" || k === "recruiter"),
  };
}
