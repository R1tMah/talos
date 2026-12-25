"use client";

import { useCallback, useEffect, useState } from "react";
import { LoadFailed } from "@/components/LoadFailed";
import { PeriodPicker } from "@/components/PeriodPicker";
import { eventOutcomeSummary } from "@/lib/interviews/eventOutcomeSummary";
import { loadPeriodMetrics } from "@/lib/prep/loadPeriodMetrics";
import type { OutcomeMetrics } from "@/lib/prep/PeriodMetrics";
import { useMetricPeriod } from "@/lib/prep/useMetricPeriod";
import { useDataChanged } from "@/lib/undo";

/**
 * What came back over an explicit period: held events by kind and canceled ones apart (contract
 * §7). Counts only: no rates, no comparison, and an empty period says "Nothing logged". Hidden
 * on a database without events.
 */
export function EventPeriodSummary({ today }: { today: string }) {
  const picker = useMetricPeriod(today, "month");
  const { period } = picker;
  const [state, setState] = useState<OutcomeMetrics | "loading" | "unavailable" | "failed">("loading");

  const { from, to } = period;
  const load = useCallback(async () => {
    const res = await loadPeriodMetrics({ from, to }, [], { today });
    setState(res.status === "ready" ? res.data.outcomes : res.status);
  }, [from, to, today]);
  useDataChanged(load);
  useEffect(() => {
    load();
  }, [load]);

  if (state === "unavailable") return null;
  const summary = typeof state === "object" ? eventOutcomeSummary(state) : null;

  return (
    <section className="card pad" aria-label="Events in a period" style={{ display: "grid", gap: "var(--s-2)" }}>
      <span className="label">Held and canceled</span>
      <PeriodPicker state={picker} />
      {state === "failed" ? (
        <LoadFailed message="Couldn’t count this period." onRetry={load} />
      ) : !summary ? (
        <span className="faint">Loading…</span>
      ) : (
        <div aria-live="polite" style={{ display: "flex", flexWrap: "wrap", gap: "var(--s-1) var(--s-4)", fontSize: "var(--t-sm)" }}>
          {summary.nothingLogged && <span className="muted">Nothing logged</span>}
          {summary.lines.map((l) => (
            <span key={l} className="num">{l}</span>
          ))}
        </div>
      )}
    </section>
  );
}
