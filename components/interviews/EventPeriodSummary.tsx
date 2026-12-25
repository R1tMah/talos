"use client";

import { useCallback, useEffect, useState } from "react";
import { Disclosure } from "@/components/Disclosure";
import { IconBarChart } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { PeriodPicker } from "@/components/PeriodPicker";
import type { RecruitingCycle } from "@/lib/recruiting/cycles/RecruitingCycle";
import { eventOutcomeSummary } from "@/lib/interviews/eventOutcomeSummary";
import { periodFoldSummary } from "@/lib/periodFolds/periodFoldSummary";
import { loadPeriodMetrics } from "@/lib/prep/loadPeriodMetrics";
import type { OutcomeMetrics } from "@/lib/prep/PeriodMetrics";
import { useMetricPeriod } from "@/lib/prep/useMetricPeriod";
import { useDataChanged } from "@/lib/undo";

/**
 * What came back over an explicit period: held events by kind and canceled ones apart (contract
 * §7). Counts only: no rates, no comparison, and an empty period says "Nothing logged". Hidden
 * on a database without events. A closed fold above the list, its row carrying the period's lines.
 * `cycles`: the earlier recruiting cycles with callbacks, offered as periods next to this one.
 */
export function EventPeriodSummary({ today, cycles = [] }: { today: string; cycles?: readonly RecruitingCycle[] }) {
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

  const closed = state === "failed" ? "Couldn’t load"
    : !summary ? "Loading…"
    : periodFoldSummary(picker.choice, period, [...(summary.nothingLogged ? ["Nothing logged"] : []), ...summary.lines]);

  return (
    <Disclosure icon={<IconBarChart size={18} />} title="Held and canceled" label="Events in a period" summary={closed}>
      <PeriodPicker state={picker} cycles={cycles} />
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
    </Disclosure>
  );
}
