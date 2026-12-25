"use client";

import { useCallback, useEffect, useState } from "react";
import { LoadFailed } from "@/components/LoadFailed";
import { Segmented } from "@/components/ui";
import { fmtDay } from "@/lib/date";
import { eventOutcomeSummary } from "@/lib/interviews/eventOutcomeSummary";
import { periodFor } from "@/lib/interviews/periodFor";
import { loadPeriodMetrics } from "@/lib/prep/loadPeriodMetrics";
import type { MetricPeriod, OutcomeMetrics } from "@/lib/prep/PeriodMetrics";
import { useDataChanged } from "@/lib/undo";

type Choice = "week" | "month" | "pick";

/**
 * What came back over an explicit period: held events by kind and canceled ones apart (contract
 * §7). Counts only: no rates, no comparison, and an empty period says "Nothing logged". Hidden
 * on a database without events.
 */
export function EventPeriodSummary({ today }: { today: string }) {
  const [choice, setChoice] = useState<Choice>("month");
  const [picked, setPicked] = useState<MetricPeriod>(() => periodFor("month", today));
  const period = choice === "pick" ? picked : periodFor(choice, today);
  const [state, setState] = useState<OutcomeMetrics | "loading" | "unavailable" | "failed">("loading");

  const { from, to } = period;
  const load = useCallback(async () => {
    if (!from || !to || from > to) return;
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
      <div style={{ display: "flex", gap: "var(--s-2)", alignItems: "center", flexWrap: "wrap", justifyContent: "space-between" }}>
        <Segmented<Choice>
          options={[{ value: "week", label: "This week" }, { value: "month", label: "This month" }, { value: "pick", label: "Pick dates" }]}
          value={choice}
          onChange={(c) => (c === "pick" && setPicked(period), setChoice(c))}
        />
        {choice !== "pick" && <span className="faint num" style={{ fontSize: "var(--t-sm)" }}>{fmtDay(from)} – {fmtDay(to)}</span>}
      </div>
      {choice === "pick" && (
        <div style={{ display: "flex", gap: "var(--s-2)", flexWrap: "wrap", alignItems: "center" }}>
          <input className="input num" type="date" aria-label="From" value={picked.from} max={picked.to || undefined} onChange={(e) => setPicked({ ...picked, from: e.target.value })} style={{ flex: "1 1 140px" }} />
          <span className="faint">to</span>
          <input className="input num" type="date" aria-label="To" value={picked.to} min={picked.from || undefined} onChange={(e) => setPicked({ ...picked, to: e.target.value })} style={{ flex: "1 1 140px" }} />
        </div>
      )}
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
