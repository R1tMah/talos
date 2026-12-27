import { daysBetween } from "./date";

/**
 * Oldest-first weeks split into the runs the chart's line joins. Up to three missing weeks
 * in a row (a trip, a sick week) stay joined, as before; four or more break the line, so it
 * doesn't draw a trend across a month with no weigh-ins.
 */
export function weightChartSegments<T extends { week: string }>(weeks: T[]): T[][] {
  const out: T[][] = [];
  for (const w of weeks) {
    const run = out.at(-1);
    if (run && daysBetween(run.at(-1)!.week, w.week) < 35) run.push(w);
    else out.push([w]);
  }
  return out;
}
