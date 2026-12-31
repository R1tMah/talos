// The TALOS home cards and the rows each can show, named once. Settings > Home cards turns
// rows on and off per card, and orders them (stored in public.home_cards); a card the owner
// hasn't touched shows its defaults, in the order listed here.
// Archiving still decides whether a tab's rows can show at all. Pure: no React, no Supabase.

import { JOURNAL_ROWS } from "./journalRows";
import { inheritPrepPicks } from "./prep/inheritPrepPicks";
import { prepToolRows } from "./prep/prepToolRows";

export interface CardRowDef {
  key: string;
  label: string; // in Settings: says what the row shows
  on: boolean; // shown by default
  /** The card's big number. Off under it on its own card, it's what the card gives a group first. */
  headline?: true;
  /** Shown on the card itself but left out of a group's defaults: too long for a shared card. */
  notInGroups?: true;
  /** Shows one line per thing it counts, each named by it (a status, a stage): each is renamed on its own, by what it counts. */
  namedByValue?: true;
}

export interface CardDef {
  key: string;
  title: string;
  rows: readonly CardRowDef[];
}

export const HOME_CARDS = [
  { key: "weight", title: "Weight", rows: [
    { key: "latest", label: "Latest weight", on: false, headline: true },
    { key: "thisWeek", label: "This week's average", on: true },
    { key: "lastWeek", label: "Last week's average", on: true },
  ] },
  { key: "lifts", title: "Lifts", rows: [
    { key: "week", label: "Workouts this week", on: false, headline: true },
    { key: "last", label: "Last workout", on: true },
  ] },
  { key: "nutrition", title: "Food log", rows: [
    { key: "calories", label: "Calories today", on: false, headline: true },
    { key: "protein", label: "Protein today vs target", on: true },
    { key: "target", label: "Calorie target", on: true },
  ] },
  { key: "meals", title: "Saved meals", rows: [{ key: "count", label: "Saved meals", on: false, headline: true }] },
  { key: "foods", title: "Foods", rows: [{ key: "count", label: "Foods", on: false, headline: true }] },
  { key: "runs", title: "Runs", rows: [
    { key: "miles", label: "Miles this week", on: false, headline: true },
    { key: "count", label: "Runs this week", on: true },
    { key: "last", label: "Last run", on: true },
  ] },
  // Recruiting (docs/recruiting/home-metrics.md). Effort and outcomes are separate rows, never
  // combined. Keys are never renamed or removed: they're saved in people's picks. Rows added in
  // 9H start off, so an existing account's untouched cards and groups show the rows they did.
  { key: "applications", title: "Applications", rows: [
    { key: "total", label: "Applied, all time", on: false, headline: true },
    { key: "appliedWeek", label: "Applied this week", on: false },
    { key: "statuses", label: "Applications by status", on: true, notInGroups: true, namedByValue: true },
    { key: "applied30", label: "Applied in the last 30 days", on: false },
    { key: "active", label: "Active opportunities", on: false },
    { key: "stages", label: "Active opportunities by stage", on: false, notInGroups: true, namedByValue: true },
    { key: "offers", label: "Offers now", on: false },
  ] },
  { key: "callbacks", title: "Callbacks", rows: [
    { key: "interviews", label: "Interviews, all time", on: false, headline: true },
    { key: "interviewsMonth", label: "Interviews held this month", on: false },
    { key: "oas", label: "Assessments taken, all time", on: true },
    { key: "recruiter", label: "Recruiter screens held, all time", on: true, notInGroups: true },
    { key: "assessmentsMonth", label: "Assessments taken this month", on: false },
    { key: "canceledMonth", label: "Canceled this month", on: false },
  ] },
  // Preparation's own rows, then a section's (LeetCode, the mocks: `<tool>.<key>`), each shown
  // only while that tool is on. Four rows by default, so a card with every section on stays short.
  { key: "prep", title: "Preparation", rows: [
    { key: "week", label: "Preparation entries this week", on: false, headline: true },
    { key: "minutesWeek", label: "Time logged this week", on: true },
    { key: "month", label: "Preparation entries this month", on: false },
    ...prepToolRows,
  ] },
  { key: "personal", title: "Journals", rows: JOURNAL_ROWS },
  { key: "learning", title: "Learning", rows: [
    { key: "today", label: "Lessons today", on: false, headline: true },
    { key: "next", label: "Next lesson", on: true },
    { key: "active", label: "Active curriculums", on: true },
  ] },
  { key: "experiences", title: "Recommendations", rows: [
    { key: "pending", label: "To try", on: false, headline: true },
    { key: "latest", label: "Latest experience", on: true },
    { key: "done", label: "Experiences logged", on: true },
  ] },
  { key: "experiences-done", title: "Experiences", rows: [
    { key: "done", label: "Experiences logged", on: false, headline: true },
    { key: "latest", label: "Latest experience", on: true },
  ] },
  { key: "chess", title: "Chess", rows: [
    { key: "today", label: "Today's record", on: false, headline: true },
    { key: "rapid", label: "Rapid rating", on: true },
    { key: "blitz", label: "Blitz rating", on: true },
    { key: "rapidChange", label: "Rapid rating change today", on: true },
  ] },
  { key: "github", title: "GitHub", rows: [
    { key: "week", label: "Commits this week", on: false, headline: true },
    { key: "today", label: "Commits today", on: true },
    { key: "month", label: "Commits this month", on: true },
  ] },
  { key: "longterm", title: "Seasons", rows: [{ key: "current", label: "Current season", on: true }] },
  { key: "reminders", title: "Long-Term Reminders", rows: [
    { key: "count", label: "Reminders", on: false, headline: true },
    { key: "next", label: "Next one to show up", on: true },
  ] },
  { key: "letters", title: "Sealed letters", rows: [
    { key: "sealed", label: "Sealed letters", on: false, headline: true },
    { key: "next", label: "Next to unlock", on: true },
  ] },
  { key: "letters-opened", title: "Opened letters", rows: [
    { key: "opened", label: "Opened letters", on: false, headline: true },
    { key: "last", label: "Last one opened", on: true },
  ] },
] as const satisfies readonly CardDef[];

export type HomeCard = (typeof HOME_CARDS)[number]["key"];
export const cardDef = (key: string): CardDef | undefined => (HOME_CARDS as readonly CardDef[]).find((c) => c.key === key);

/** The owner's picks: card key -> the row keys to show, in order. A card that's missing uses its defaults. */
export type CardConfig = Partial<Record<string, string[]>>;

/** The row keys a card shows under this config, in the order they show. */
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
  /** On a line that shows one pill per status or stage: the status or stage this pill counts, which names it. */
  of?: string;
  /** Said after the value when the row stands for a card's big number (in a group, or picked under its own). */
  unit?: string;
  /** Untouched card only: show this row even if it's off by default (a fallback, e.g. when another tab is archived). */
  fallback?: boolean;
  /** Made up, not the user's: onboarding's example numbers (lib/examples), shown muted and labeled. */
  example?: true;
}

/**
 * The rows of `card` to show, with their keys. An untouched card shows its default rows in the
 * order given; a customized one shows exactly what was picked, in the picked order (rows that
 * share a key stay together, in the order given).
 */
export function pickKeyedRows<V>(card: string, config: CardConfig | null, rows: KeyedRow<V>[]): KeyedRow<V>[] {
  const picked = config?.[card];
  if (!picked) {
    const on = shownRows(card, null);
    return rows.filter((r) => on.has(r.key) || r.fallback);
  }
  return [...new Set(picked)].flatMap((k) => rows.filter((r) => r.key === k));
}

/** A row's value with its unit after it, for StatCard. */
export function rowValue<V>(row: KeyedRow<V>): V | string {
  return row.unit && (typeof row.value === "string" || typeof row.value === "number") ? `${row.value} ${row.unit}` : row.value;
}

/** The rows of `card` to show, in order. Customized cards show exactly what was picked. */
export function pickRows<V>(card: string, config: CardConfig | null, rows: KeyedRow<V>[]): { label: string; value: V | string }[] {
  return pickKeyedRows(card, config, rows).map((r) => ({ label: r.label, value: rowValue(r) }));
}

/** Only known rows, once each, in the order picked: what gets saved. */
export function cleanPick(card: string, keys: string[]): string[] {
  const known = new Set(cardDef(card)?.rows.map((r) => r.key));
  return [...new Set(keys)].filter((k) => known.has(k));
}

/**
 * Picks made on the old Recruiting card carry to the cards that came from it: its Applications
 * by status row to Applications, its OA and recruiter rows to Callbacks. A card the user already
 * customized keeps its own picks, and a card nobody touched stays untouched. LeetCode's and the
 * mocks' picks carry to Preparation the same way (lib/prep/inheritPrepPicks.ts).
 */
export function inheritLegacyPicks(saved: CardConfig | null): CardConfig | null {
  const config = inheritPrepPicks(saved);
  const old = config?.recruiting;
  if (!config || !old) return config;
  return {
    ...config,
    applications: config.applications ?? old.filter((k) => k === "statuses"),
    callbacks: config.callbacks ?? old.filter((k) => k === "oas" || k === "recruiter"),
  };
}
