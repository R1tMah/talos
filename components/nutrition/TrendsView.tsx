"use client";

import { SummaryStrip } from "@/components/StatCard";
import { SectionTitle } from "@/components/ui";
import { fmtDay, fmtDow, fmtNum } from "@/lib/date";
import { grams } from "@/lib/nutrition/grams";
import { weekSummary } from "@/lib/nutrition/weekSummary";
import type { DayTotal } from "@/lib/nutritionData";

/** Trends: the selected day's week, and every logged day; picking one opens it in Food log. */
export function TrendsView({
  days, date, today, onPickDay,
}: {
  days: DayTotal[];
  date: string;
  today: string;
  onPickDay: (date: string) => void;
}) {
  const week = weekSummary(days, date, today);
  return (
    <>
      <SummaryStrip
        grid
        items={[
          { label: week.current ? "Week so far" : `Week of ${fmtDay(week.start)}`, value: fmtNum(week.cal), unit: "kcal" },
          { label: "Days logged", value: week.logged, sub: `of ${week.length}` },
          { label: "Daily avg", value: week.avgCal == null ? "–" : fmtNum(week.avgCal), unit: "kcal" },
          { label: "Avg protein", value: week.avgProtein == null ? "–" : grams(week.avgProtein), unit: "g" },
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
              onClick={() => onPickDay(d.date)}
            >
              <span className="row-label" style={d.date === date ? { color: "var(--accent)", fontWeight: 600 } : undefined}>
                {fmtDow(d.date)} {fmtDay(d.date)}
              </span>
              <span className="num" style={{ fontSize: "var(--t-sm)" }}>
                {fmtNum(d.cal)} <span className="faint">/ {fmtNum(d.calTarget)}</span>
              </span>
              <span className="num muted" style={{ fontSize: "var(--t-sm)", minWidth: 44, textAlign: "right" }}>{grams(d.p)} g</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
