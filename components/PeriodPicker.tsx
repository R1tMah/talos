"use client";

import { Segmented } from "@/components/ui";
import { fmtFullDay } from "@/lib/date";
import type { useMetricPeriod } from "@/lib/prep/useMetricPeriod";
import type { MetricPeriodChoice } from "@/lib/prep/metricPeriod";

const CHOICES: { value: MetricPeriodChoice; label: string }[] = [
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "pick", label: "Pick dates" },
];

/** The period picker both 9E summaries share: same words, same days, and the span read out below. */
export function PeriodPicker({ state }: { state: ReturnType<typeof useMetricPeriod> }) {
  const { choice, setChoice, picked, setPicked, period } = state;
  return (
    <div style={{ display: "grid", gap: "var(--s-2)" }}>
      <Segmented options={CHOICES} value={choice} onChange={setChoice} />
      {choice === "pick" && (
        <div style={{ display: "flex", gap: "var(--s-2)", flexWrap: "wrap", alignItems: "center" }}>
          <input className="input num" type="date" aria-label="From" value={picked.from} onChange={(e) => setPicked({ ...picked, from: e.target.value })} style={{ flex: "1 1 140px" }} />
          <span className="faint">to</span>
          <input className="input num" type="date" aria-label="To" value={picked.to} onChange={(e) => setPicked({ ...picked, to: e.target.value })} style={{ flex: "1 1 140px" }} />
        </div>
      )}
      <span className="faint num" style={{ fontSize: "var(--t-sm)" }}>
        {period.from === period.to ? fmtFullDay(period.from) : `${fmtFullDay(period.from)} – ${fmtFullDay(period.to)}`}
      </span>
    </div>
  );
}
