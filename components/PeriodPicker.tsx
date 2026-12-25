"use client";

import { Segmented } from "@/components/ui";
import { fmtFullDay } from "@/lib/date";
import type { useMetricPeriod } from "@/lib/prep/useMetricPeriod";
import type { MetricPeriodChoice } from "@/lib/prep/metricPeriod";
import type { RecruitingCycle } from "@/lib/recruiting/cycles/RecruitingCycle";

/**
 * The period picker the 9E summaries share: same words, same days, and the span read out below.
 * With `cycles` (the earlier recruiting cycles that have data, newest first) it also offers this
 * cycle and each of those, between the month and Pick dates.
 */
export function PeriodPicker({ state, cycles }: { state: ReturnType<typeof useMetricPeriod>; cycles?: readonly RecruitingCycle[] }) {
  const { choice, setChoice, picked, setPicked, period } = state;
  const choices: { value: MetricPeriodChoice; label: string }[] = [
    { value: "week", label: "This week" },
    { value: "month", label: "This month" },
    ...(cycles
      ? [{ value: "cycle" as const, label: "This cycle" }, ...cycles.map((c) => ({ value: `cycle:${c.start}` as const, label: c.name }))]
      : []),
    { value: "pick", label: "Pick dates" },
  ];
  return (
    <div style={{ display: "grid", gap: "var(--s-2)" }}>
      <Segmented options={choices} value={choice} onChange={setChoice} scrollable={!!cycles} />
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
