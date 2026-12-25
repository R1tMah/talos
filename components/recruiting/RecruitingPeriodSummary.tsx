"use client";

import { useCallback } from "react";
import { Disclosure } from "@/components/Disclosure";
import { IconBarChart } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { PeriodPicker } from "@/components/PeriodPicker";
import { useDocumentLoad } from "@/lib/documents/useDocumentLoad";
import type { SpecialistModule } from "@/lib/prep/PeriodMetrics";
import { periodFoldSummary } from "@/lib/periodFolds/periodFoldSummary";
import { useMetricPeriod } from "@/lib/prep/useMetricPeriod";
import type { RecruitingCycle } from "@/lib/recruiting/cycles/RecruitingCycle";
import { loadPeriodCounts } from "@/lib/recruiting/metrics/loadPeriodCounts";
import { periodSummaryLines } from "@/lib/recruiting/overview/periodSummaryLines";
import s from "@/components/prep/prep.module.css";

/**
 * The overview's summary: what was done and what came back over a period the user picks, as two
 * separate lists, counted the way Home's recruiting rows are (loadPeriodCounts), so this week's
 * "Applications sent" here is Home's "Applied this wk". Specialist counts show only for `modules`.
 * A closed fold, like Preparation's and Callbacks' summaries: its row carries the period's lines.
 * `cycles`: the earlier recruiting cycles with data, offered as periods next to this cycle.
 */
export function RecruitingPeriodSummary({ modules, today, applications, prep, cycles = [] }: {
  modules: readonly SpecialistModule[];
  today: string;
  applications: boolean;
  prep: boolean;
  cycles?: readonly RecruitingCycle[];
}) {
  const picker = useMetricPeriod(today, "week");
  const { period } = picker;
  const moduleKey = modules.join(",");
  const load = useCallback(async () => {
    try {
      const data = await loadPeriodCounts({ from: period.from, to: period.to }, moduleKey ? (moduleKey.split(",") as SpecialistModule[]) : [], today);
      return { status: "ready" as const, data };
    } catch (e) {
      return { status: "failed" as const, reason: e instanceof Error ? e.message : "Couldn't load the summary." };
    }
  }, [period.from, period.to, moduleKey, today]);
  const { result, stale, reload } = useDocumentLoad(load);
  const lines = result?.status === "ready" ? periodSummaryLines(result.data, { applications, prep }) : null;
  const summary = !result ? "Loading…"
    : !lines ? "Couldn’t load"
    : periodFoldSummary(picker.choice, period, [
      ...(lines.did.length ? lines.did : ["Nothing logged"]),
      ...(lines.cameBack.nothingLogged ? ["Nothing logged"] : []),
      ...lines.cameBack.lines,
    ]);

  return (
    <Disclosure icon={<IconBarChart size={18} />} title="Summary" label="Summary" summary={summary}>
      <PeriodPicker state={picker} cycles={cycles} />
      {!result ? (
        <p className={s.note}>Loading…</p>
      ) : !lines ? (
        <LoadFailed message="Couldn’t load the summary." onRetry={reload} />
      ) : (
        <>
          {stale && <LoadFailed message="Couldn’t refresh the summary; showing what was loaded." onRetry={reload} />}
          <div className={s.groups}>
            <div className={s.group}>
              <h3>What you did</h3>
              <ul className={s.lines}>
                {lines.did.length === 0 && <li className="muted">Nothing logged</li>}
                {lines.did.map((l) => <li key={l}>{l}</li>)}
              </ul>
              <p className={s.note}>Applications by the day applied; only what was logged here.</p>
            </div>
            <div className={s.group}>
              <h3>What came back</h3>
              <ul className={s.lines}>
                {lines.cameBack.nothingLogged && <li className="muted">Nothing logged</li>}
                {lines.cameBack.lines.map((l) => <li key={l}>{l}</li>)}
              </ul>
              <p className={s.note}>Events marked held in this period. Offers are as they stand now.</p>
            </div>
          </div>
        </>
      )}
    </Disclosure>
  );
}
