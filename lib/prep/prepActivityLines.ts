// No "use client": pure, so it's unit tested.

import { fmtMinutes } from "./fmtMinutes";
import type { EffortMetrics } from "./PeriodMetrics";

/** Per-activity and per-unit lines under the summary's first line: counts as logged, nothing compared. */
export function prepActivityLines(e: Pick<EffortMetrics, "byActivity" | "amounts">): { activities: string[]; amounts: string[] } {
  return {
    activities: e.byActivity.map((a) => `${a.name}: ${a.entries} ${a.entries === 1 ? "entry" : "entries"}${a.minutes ? ` · ${fmtMinutes(a.minutes)}` : ""}`),
    amounts: e.amounts.map((x) => (x.unit ? `${x.total} ${x.unit}` : `${x.total} (no unit)`)),
  };
}
