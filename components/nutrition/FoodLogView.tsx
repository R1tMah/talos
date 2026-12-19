"use client";

import { DataTable } from "@/components/DataTable";
import { DayPicker } from "@/components/DayPicker";
import { IconCamera } from "@/components/Icons";
import { LabelCameraInput } from "@/components/LabelCameraInput";
import type { SheetState } from "@/components/NutritionScreen";
import { SummaryStrip } from "@/components/StatCard";
import { Fab, SectionTitle, Tag } from "@/components/ui";
import { fmtDay, fmtDow, fmtNum } from "@/lib/date";
import { grams } from "@/lib/nutrition/grams";
import { remainingText } from "@/lib/nutrition/remainingText";
import { weekSummary } from "@/lib/nutrition/weekSummary";
import { nutritionApi, type FoodSource, type NutritionData, type WriteResult } from "@/lib/nutritionData";

const SOURCE_LABEL: Record<FoodSource, string> = { typed: "typed", saved_meal: "saved meal", photo_estimate: "estimate" };

const pct = (v: number, t: number) => `${Math.min(100, t ? (v / t) * 100 : 0)}%`;
const portionText = (e: { portions: number | null; unit: string | null }) =>
  e.portions == null ? "" : `${grams(e.portions)} ${e.unit ?? "serving"}`;

/** Food log: the selected day's totals and entries, and the week so far. */
export function FoodLogView({
  data, date, today, onDate, open, openAddFood, run, aiOff,
}: {
  data: NutritionData;
  date: string;
  today: string;
  onDate: (date: string) => void;
  open: (s: SheetState) => void;
  openAddFood: () => void;
  run: (write: Promise<WriteResult>, ok?: string) => Promise<void>;
  aiOff: boolean;
}) {
  const { entries, days, targets } = data;
  const day = days.find((d) => d.date === date);
  const week = weekSummary(days, date, today);
  return (
    <>
      <DayPicker date={date} today={today} onChange={onDate} has={new Set(days.map((d) => d.date))} />

      <div className="card pad macros">
        <div className="grid-2" style={{ gap: "var(--s-4)" }}>
          <div>
            <div className="macro-head">
              <span className="label">
                Calories <span className="faint num">({remainingText(day?.cal ?? 0, targets.cal, fmtNum)})</span>
              </span>
            </div>
            <div className="macro-big num">
              {fmtNum(day?.cal ?? 0)} <small>/ {fmtNum(targets.cal)}</small>
            </div>
            <div className="meter" style={{ marginTop: 8 }}>
              <div style={{ width: pct(day?.cal ?? 0, targets.cal) }} />
            </div>
          </div>
          <div>
            <div className="macro-head">
              <span className="label">
                Protein <span className="faint num">({remainingText(day?.p ?? 0, targets.p, grams, " g")})</span>
              </span>
            </div>
            <div className="macro-big num">
              {grams(day?.p ?? 0)} <small>/ {targets.p} g</small>
            </div>
            <div className="meter" style={{ marginTop: 8 }}>
              <div style={{ width: pct(day?.p ?? 0, targets.p) }} />
            </div>
          </div>
        </div>
      </div>

      <SummaryStrip
        grid
        items={[
          { label: week.current ? "Week so far" : `Week of ${fmtDay(week.start)}`, value: fmtNum(week.cal), unit: "kcal" },
          { label: "Days logged", value: week.logged, sub: `of ${week.length}` },
          { label: "Daily avg", value: week.avgCal == null ? "–" : fmtNum(week.avgCal), unit: "kcal" },
          { label: "Avg protein", value: week.avgProtein == null ? "–" : grams(week.avgProtein), unit: "g" },
        ]}
      />

      <SectionTitle>
        {date === today ? "Today" : `${fmtDow(date)} ${fmtDay(date)}`}, {entries.length} entries
      </SectionTitle>
      <DataTable
        rows={entries}
        empty="Nothing logged this day."
        onAdd={openAddFood}
        onRowClick={(r) => open(r.portions != null ? { kind: "portions", row: r } : { kind: "typed", row: r })}
        onDelete={(r) => run(nutritionApi.removeEntry(r.id))}
        columns={[
          {
            key: "name", label: "Food", width: "1fr",
            render: (r) => (
              <>
                <div className="cell-main">{r.name}</div>
                <div style={{ marginTop: 3, display: "flex", gap: 6, alignItems: "center" }}>
                  <Tag>{r.source === "typed" && r.portions != null ? "food" : SOURCE_LABEL[r.source]}</Tag>
                  {r.portions != null && <span className="faint num">× {portionText(r)}</span>}
                </div>
              </>
            ),
          },
          { key: "cal", label: "kcal", width: "48px", align: "right", render: (r) => fmtNum(r.cal) },
          { key: "p", label: "P", width: "40px", align: "right", render: (r) => <span className="muted">{grams(r.p)}</span> },
        ]}
      />

      {!aiOff && (
        <LabelCameraInput className="fab fab-camera" label="Scan a nutrition label" onPhoto={(file) => open({ kind: "label", file })}>
          <IconCamera size={22} />
        </LabelCameraInput>
      )}
      <Fab onClick={openAddFood} />
    </>
  );
}
