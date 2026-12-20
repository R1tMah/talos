"use client";

import { DayPicker } from "@/components/DayPicker";
import { IconCamera, IconPlus } from "@/components/Icons";
import { LabelCameraInput } from "@/components/LabelCameraInput";
import type { SheetState } from "@/components/NutritionScreen";
import { DaySummary } from "@/components/nutrition/DaySummary";
import { FoodLogRow } from "@/components/nutrition/FoodLogRow";
import { WeekSummary } from "@/components/nutrition/WeekSummary";
import { dayTotals } from "@/lib/nutrition/dayTotals";
import { weekSummary } from "@/lib/nutrition/weekSummary";
import { nutritionApi, type NutritionData, type WriteResult } from "@/lib/nutritionData";

/** Food log: the day's totals and the week so far, one Add food button, and the day's entries. */
export function FoodLogView({
  data, date, today, onDate, targets, open, openAddFood, run, canScan,
}: {
  data: NutritionData;
  date: string;
  today: string;
  onDate: (date: string) => void;
  /** The day's targets, or null when they aren't shown (showTargets). */
  targets: { cal: number; p: number } | null;
  open: (s: SheetState) => void;
  openAddFood: () => void;
  run: (write: Promise<WriteResult>, ok?: string) => Promise<void>;
  canScan: boolean;
}) {
  const { entries, days } = data;
  const addButton = (
    <button type="button" className="btn btn-primary nl-add" onClick={openAddFood}>
      <IconPlus size={18} /> Add food
    </button>
  );
  return (
    <>
      <DayPicker date={date} today={today} onChange={onDate} has={new Set(days.map((d) => d.date))} />

      <section className="card pad nl-summary" aria-label="Totals">
        <DaySummary
          date={date}
          today={today}
          totals={dayTotals(entries)}
          targets={targets}
          macroTargets={data.macroTargets}
          missingMacros={{ carbs: entries.some((entry) => entry.carbs == null), fat: entries.some((entry) => entry.fat == null) }}
        />
        <WeekSummary week={weekSummary(days, date, today)} />
      </section>

      <div className="nl-actions">
        {addButton}
        {/* The label scan reads the photo with Claude: not while the user's AI is off. */}
        {canScan && (
          <LabelCameraInput className="btn nl-scan" label="Scan a nutrition label" onPhoto={(file) => open({ kind: "label", file })}>
            <IconCamera size={18} /> Scan label
          </LabelCameraInput>
        )}
      </div>

      {entries.length === 0 ? (
        <div className="card nl-empty">
          <span>Nothing logged{date === today ? " today" : " this day"}.</span>
          <button type="button" className="btn btn-sm" onClick={openAddFood}>
            <IconPlus size={14} /> Add food
          </button>
        </div>
      ) : (
        <ul className="card nl-list" aria-label={`Entries, ${entries.length}`}>
          {entries.map((e) => (
            <FoodLogRow
              key={e.id}
              entry={e}
              onOpen={() => open(e.portions != null ? { kind: "portions", row: e } : { kind: "typed", row: e })}
              onDelete={() => run(nutritionApi.removeEntry(e.id))}
            />
          ))}
        </ul>
      )}
    </>
  );
}
