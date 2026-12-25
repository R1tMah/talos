"use client";

import { useCallback } from "react";
import { Disclosure } from "@/components/Disclosure";
import { IconBarChart } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { PeriodPicker } from "@/components/PeriodPicker";
import { useDocumentLoad } from "@/lib/documents/useDocumentLoad";
import { loadPeriodMetrics } from "@/lib/prep/loadPeriodMetrics";
import { eventOutcomeSummary } from "@/lib/interviews/eventOutcomeSummary";
import { effortWords } from "@/lib/prep/effortWords";
import { periodFoldSummary } from "@/lib/periodFolds/periodFoldSummary";
import type { SpecialistModule } from "@/lib/prep/PeriodMetrics";
import { useMetricPeriod } from "@/lib/prep/useMetricPeriod";
import { PrepEffortGroup } from "./PrepEffortGroup";
import s from "./prep.module.css";

/**
 * What was logged and what came back over a period the user picks (roadmap 9E-06), as two
 * separate groups. Counts only: no ratio, rate, streak, target or comparison, and an empty
 * period reads "Nothing logged". Specialist counts show only for trackers in `modules`. A closed
 * fold: the counts are for looking back, never something due now, so its row carries the gist.
 */
export function PrepPeriodSummary({ modules, today }: { modules: readonly SpecialistModule[]; today: string }) {
  const picker = useMetricPeriod(today, "week");
  const { period } = picker;
  const moduleKey = modules.join(",");
  const load = useCallback(
    () => loadPeriodMetrics({ from: period.from, to: period.to }, moduleKey ? (moduleKey.split(",") as SpecialistModule[]) : [], { today }),
    [period.from, period.to, moduleKey, today],
  );
  const { result, stale, reload } = useDocumentLoad(load);
  // The same lines the Callbacks summary shows, so one period reads the same on both screens.
  const outcomes = result?.status === "ready" ? eventOutcomeSummary(result.data.outcomes) : null;

  const summary = !result ? "Loading…"
    : result.status === "failed" ? "Couldn’t load"
    : result.status !== "ready" ? "Not available yet"
    : periodFoldSummary(picker.choice, period, [effortWords(result.data.effort)[0], ...outcomes!.lines]);

  return (
    <Disclosure icon={<IconBarChart size={18} />} title="Summary" label="Summary" summary={summary}>
      <PeriodPicker state={picker} />

      {!result ? (
        <p className={s.note}>Loading…</p>
      ) : result.status === "failed" ? (
        <LoadFailed message="Couldn’t load the summary." onRetry={reload} />
      ) : result.status !== "ready" ? (
        <p className={s.note}>The summary isn’t available yet.</p>
      ) : (
        <>
          {stale && <LoadFailed message="Couldn’t refresh the summary; showing what was loaded." onRetry={reload} />}
          <div className={s.groups}>
            <PrepEffortGroup effort={result.data.effort} />
            <div className={s.group}>
              <h3>What came back</h3>
              <ul className={s.lines}>
                {outcomes!.nothingLogged && <li className="muted">Nothing logged</li>}
                {outcomes!.lines.map((l) => <li key={l}>{l}</li>)}
              </ul>
              <p className={s.note}>Held events in this period; offers as they stand now.</p>
            </div>
          </div>
        </>
      )}
    </Disclosure>
  );
}
