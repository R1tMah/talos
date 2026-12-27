"use client";

import type { WeightChartRange } from "@/lib/weightChartRange";

/** How far back the weight chart draws. Only the options worth offering are passed in. */
export function WeightRangePicker({
  options, value, onChange,
}: {
  options: { value: WeightChartRange; label: string }[];
  value: WeightChartRange;
  onChange: (v: WeightChartRange) => void;
}) {
  return (
    <div className="weight-chart-range" role="group" aria-label="Chart range">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
