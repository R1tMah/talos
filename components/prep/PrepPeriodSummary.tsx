"use client";

import { useCallback, useState } from "react";
import { LoadFailed } from "@/components/LoadFailed";
import { Segmented } from "@/components/ui";
import { fmtFullDay } from "@/lib/date";
import { useDocumentLoad } from "@/lib/documents/useDocumentLoad";
import { loadPeriodMetrics } from "@/lib/prep/loadPeriodMetrics";
import { outcomeWords } from "@/lib/prep/outcomeWords";
import type { SpecialistModule } from "@/lib/prep/PeriodMetrics";
import { prepPeriod, type PrepPeriodChoice } from "@/lib/prep/prepPeriod";
import { PrepEffortGroup } from "./PrepEffortGroup";
import s from "./prep.module.css";

const CHOICES: { value: PrepPeriodChoice; label: string }[] = [
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "custom", label: "Custom" },
];

/**
 * What was logged and what came back over a period the user picks (roadmap 9E-06), as two
 * separate groups. Counts only: no ratio, rate, streak, target or comparison, and an empty
 * period reads "Nothing logged". Specialist counts show only for trackers in `modules`.
 */
export function PrepPeriodSummary({ modules, today }: { modules: readonly SpecialistModule[]; today: string }) {
  const [choice, setChoice] = useState<PrepPeriodChoice>("week");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const period = prepPeriod(choice, today, custom);
  const moduleKey = modules.join(",");
  const load = useCallback(
    () => loadPeriodMetrics({ from: period.from, to: period.to }, moduleKey ? (moduleKey.split(",") as SpecialistModule[]) : [], { today }),
    [period.from, period.to, moduleKey, today],
  );
  const { result, stale, reload } = useDocumentLoad(load);

  return (
    <section className={`card pad ${s.section}`} aria-label="Summary">
      <div className={s.head}>
        <span className="label">Summary</span>
        <Segmented options={CHOICES} value={choice} onChange={setChoice} />
      </div>
      {choice === "custom" && (
        <div className={s.range}>
          <label>
            <span className="label">From</span>
            <input className="input" type="date" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
          </label>
          <label>
            <span className="label">To</span>
            <input className="input" type="date" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
          </label>
        </div>
      )}
      <p className={s.note}>
        {period.from === period.to ? fmtFullDay(period.from) : `${fmtFullDay(period.from)} – ${fmtFullDay(period.to)}`}
      </p>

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
                {outcomeWords(result.data.outcomes).map((l) => <li key={l}>{l}</li>)}
              </ul>
              <p className={s.note}>Events marked held in this period. Offers are as they stand now.</p>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
