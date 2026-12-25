// No "use client": pure, so it's unit tested.

import type { RecruitingCycle } from "./RecruitingCycle";

/**
 * The recruiting cycle a day (YYYY-MM-DD) falls in. Internship recruiting opens over the summer
 * for the next summer, so a cycle runs July 1 to June 30, derived from the date alone: no
 * setting, no table. A cycle's own `from` maps back to it, so recruitingCycleOf(`${start}-07-01`)
 * is the cycle that starts that year.
 */
export function recruitingCycleOf(day: string): RecruitingCycle {
  const year = Number(day.slice(0, 4));
  const start = day.slice(5, 7) >= "07" ? year : year - 1;
  return { start, name: `${start}–${String(start + 1).slice(-2)}`, from: `${start}-07-01`, to: `${start + 1}-06-30` };
}
