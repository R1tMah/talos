"use client";

import { MacroProgress } from "./MacroProgress";
import { fmtDay, fmtDow, fmtNum } from "@/lib/date";
import { grams } from "@/lib/nutrition/grams";
import { remainingText } from "@/lib/nutrition/remainingText";

const pct = (v: number, t: number) => `${Math.min(100, t ? (v / t) * 100 : 0)}%`;

/**
 * The day's calories and protein. With targets on: the target, a meter and what's left or over;
 * without, the totals alone. A day with no entries says so rather than showing zeros.
 */
export function DaySummary({
  date, today, totals, targets, macroTargets, missingMacros,
}: {
  date: string;
  today: string;
  totals: { cal: number; p: number; carbs?: number | null; fat?: number | null } | null;
  /** Null hides target, meter and left/over. */
  targets: { cal: number; p: number } | null;
  macroTargets?: { carbs: number | null; fat: number | null };
  missingMacros?: { carbs: boolean; fat: boolean };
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
      {(macroTargets?.carbs != null || macroTargets?.fat != null) && (
        <div className="nl-totals nl-macro-progress">
          {macroTargets.carbs != null && (
            <MacroProgress label="Carbs" target={macroTargets.carbs} amount={totals ? totals.carbs ?? null : 0} missing={missingMacros?.carbs ?? false} />
          )}
          {macroTargets.fat != null && (
            <MacroProgress label="Fat" target={macroTargets.fat} amount={totals ? totals.fat ?? null : 0} missing={missingMacros?.fat ?? false} />
          )}
        </div>
      )}
      {totals && ((totals.carbs != null && macroTargets?.carbs == null) || (totals.fat != null && macroTargets?.fat == null)) && (
        <p className="nl-target num">
          Logged macros{totals.carbs != null && macroTargets?.carbs == null && ` · ${grams(totals.carbs)} g carbs`}
          {totals.fat != null && macroTargets?.fat == null && ` · ${grams(totals.fat)} g fat`}
        </p>
      )}
    </div>
  );
}
