"use client";

import { addDays, fmtDay, fmtNum } from "@/lib/date";
import { grams } from "@/lib/nutrition/grams";
import type { WeekSummary as Week } from "@/lib/nutrition/weekSummary";

export function WeekSummary({ week }: { week: Week }) {
  const end = addDays(week.start, 6);
  const range = week.start.slice(0, 7) === end.slice(0, 7)
    ? `${fmtDay(week.start)}–${Number(end.slice(8))}`
    : `${fmtDay(week.start)}–${fmtDay(end)}`;

  return (
    <section className="nl-week" aria-label="Weekly summary">
      <div className="nl-week-line">
        <h3>{week.current ? "This week" : "Selected week"}</h3>
        <span>{range}</span>
      </div>
      {week.avgCal == null ? (
        <span>Nothing logged {week.current ? "this week yet" : "that week"}</span>
      ) : (
        <>
          <dl className="nl-week-stats">
            <div><dt>Daily average</dt><dd className="num">{fmtNum(week.avgCal)} <small>kcal</small></dd></div>
            <div><dt>Average protein</dt><dd className="num">{grams(week.avgProtein)} <small>g</small></dd></div>
          </dl>
          <div className="nl-week-line nl-week-footer num">
            <span>{fmtNum(week.cal)} kcal logged</span>
            <span>{week.logged} of {week.length} days logged</span>
          </div>
        </>
      )}
    </section>
  );
}
