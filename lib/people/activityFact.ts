import type { ActivityRow } from "./ActivityRow";

/** People's one-line take on an account's activity: how many trackers it has entries in. */
export function activityFact(rows: ActivityRow[]): string {
  const n = new Set(rows.filter((r) => Number(r.entries) > 0).map((r) => r.tracker)).size;
  return n ? `Logs in ${n} tracker${n === 1 ? "" : "s"}` : "No entries yet";
}
