// No "use client": pure, so it's unit tested.

import type { RecruitingCycle } from "./RecruitingCycle";
import { recruitingCycleOf } from "./recruitingCycleOf";

/**
 * Rows dated before today's recruiting cycle, grouped by the cycle they fall in, newest cycle
 * first, each group in the order given. Undated rows and anything in this cycle or later aren't
 * in any group: they stay in the current lists.
 */
export function earlierCycleGroups<T>(rows: readonly T[], dateOf: (row: T) => string | null, today: string): { cycle: RecruitingCycle; rows: T[] }[] {
  const now = recruitingCycleOf(today);
  const groups = new Map<number, { cycle: RecruitingCycle; rows: T[] }>();
  for (const row of rows) {
    const d = dateOf(row);
    if (!d || d >= now.from) continue;
    const cycle = recruitingCycleOf(d);
    if (!groups.has(cycle.start)) groups.set(cycle.start, { cycle, rows: [] });
    groups.get(cycle.start)!.rows.push(row);
  }
  return [...groups.values()].sort((a, b) => b.cycle.start - a.cycle.start);
}
