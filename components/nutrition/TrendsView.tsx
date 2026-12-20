"use client";

import { SummaryStrip } from "@/components/StatCard";
import { SectionTitle } from "@/components/ui";
import { fmtDay, fmtDow, fmtNum } from "@/lib/date";
import { grams } from "@/lib/nutrition/grams";
import { weekLabel } from "@/lib/nutrition/weekLabel";
import { weekSummary } from "@/lib/nutrition/weekSummary";
import type { DayTotal } from "@/lib/nutritionData";

/** Trends: the selected day's week, and every logged day; picking one opens it in Food log. */
export function TrendsView({
  days, date, today, targetsShown, onPickDay,
}: {
  days: DayTotal[];
  date: string;
  today: string;
  /** Each logged day shows its stored calorie target beside its total (showTargets). */
  targetsShown: boolean;
  onPickDay: (date: string) => void;
}) {
  const week = weekSummary(days, date, today);
  const none = week.logged === 0;
  return (
    <>
      <SectionTitle>{weekLabel(week)}</SectionTitle>
      <SummaryStrip
        grid
        items={[
          { label: "Logged", value: fmtNum(week.cal), unit: "kcal" },
          { label: "Days logged", value: week.logged, sub: `of ${week.length}` },
          { label: "Daily average", value: none ? "–" : fmtNum(week.avgCal!), unit: "kcal", sub: none ? undefined : `of ${week.logged} logged day${week.logged === 1 ? "" : "s"}` },
          { label: "Average protein", value: none ? "–" : grams(week.avgProtein), unit: "g" },
        ]}
      />

      <SectionTitle>Logged days ({days.length})</SectionTitle>
      {days.length === 0 ? (
        <div className="card">
          <div className="empty"><span>Nothing logged yet.</span></div>
        </div>
      ) : (
        <div className="card">
          {days.map((d) => (
            <button
              key={d.date}
              type="button"
              className="row"
              aria-current={d.date === date ? "date" : undefined}
              aria-label={`${fmtDow(d.date)} ${fmtDay(d.date)}: ${fmtNum(d.cal)} kcal, ${grams(d.p)} g protein. Open in Food log`}
              onClick={() => onPickDay(d.date)}
            >
              <span className="row-label" style={d.date === date ? { color: "var(--accent)", fontWeight: 600 } : undefined}>
                {fmtDow(d.date)} {fmtDay(d.date)}
              </span>
              <span className="num" style={{ fontSize: "var(--t-sm)" }}>
                {fmtNum(d.cal)} kcal{targetsShown && <span className="faint"> / {fmtNum(d.calTarget)}</span>}
              </span>
              <span className="num muted" style={{ fontSize: "var(--t-sm)", minWidth: 64, textAlign: "right" }}>{grams(d.p)} g protein</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
