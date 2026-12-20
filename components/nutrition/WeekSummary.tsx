"use client";

import { fmtNum } from "@/lib/date";
import { grams } from "@/lib/nutrition/grams";
import { weekLabel } from "@/lib/nutrition/weekLabel";
import type { WeekSummary as Week } from "@/lib/nutrition/weekSummary";

/** The week so far in two lines: logged calories and the average over logged days only, then protein and days logged. */
export function WeekSummary({ week }: { week: Week }) {
  const days = (n: number) => `${n} logged day${n === 1 ? "" : "s"}`;
  return (
    <div className="nl-week">
      <span className="nl-week-label">{weekLabel(week)}</span>
      {week.avgCal == null ? (
        <span className="nl-week-line">Nothing logged {week.current ? "this week yet" : "that week"}</span>
      ) : (
        <>
          <span className="nl-week-line num">
            {fmtNum(week.cal)} kcal · avg {fmtNum(week.avgCal)} kcal of {days(week.logged)}
          </span>
          <span className="nl-week-line nl-week-sub num">
            avg {grams(week.avgProtein)} g protein · {week.logged} of {week.length} days logged
          </span>
        </>
      )}
    </div>
  );
}
