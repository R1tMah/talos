"use client";

import { fmtDay, fmtDow, fmtNum } from "@/lib/date";
import { grams } from "@/lib/nutrition/grams";
import { remainingText } from "@/lib/nutrition/remainingText";

const pct = (v: number, t: number) => `${Math.min(100, t ? (v / t) * 100 : 0)}%`;

/**
 * The day's calories and protein. With targets on: the target, a meter and what's left or over;
 * without, the totals alone. A day with no entries says so rather than showing zeros.
 */
export function DaySummary({
  date, today, totals, targets,
}: {
  date: string;
  today: string;
  totals: { cal: number; p: number } | null;
  /** Null hides target, meter and left/over. */
  targets: { cal: number; p: number } | null;
}) {
  const heading = date === today ? "Today" : `${fmtDow(date)} ${fmtDay(date)}`;
  return (
    <div className="nl-day">
      <h2 className="nl-heading">{heading}</h2>
      {!totals ? (
        <p className="nl-nothing">
          Nothing logged
          {targets && (
            <span className="nl-target num"> · target {fmtNum(targets.cal)} kcal, {grams(targets.p)} g protein</span>
          )}
        </p>
      ) : (
        <div className="nl-totals">
          <div>
            <div className="nl-big num">
              {fmtNum(totals.cal)} <small>kcal</small>
            </div>
            {targets && (
              <>
                <div className="nl-target num">
                  of {fmtNum(targets.cal)} · {remainingText(totals.cal, targets.cal, fmtNum)}
                </div>
                <div className="meter" aria-hidden><div style={{ width: pct(totals.cal, targets.cal) }} /></div>
              </>
            )}
          </div>
          <div>
            <div className="nl-big num">
              {grams(totals.p)} <small>g protein</small>
            </div>
            {targets && (
              <>
                <div className="nl-target num">
                  of {grams(targets.p)} g · {remainingText(totals.p, targets.p, grams, " g")}
                </div>
                <div className="meter" aria-hidden><div style={{ width: pct(totals.p, targets.p) }} /></div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
