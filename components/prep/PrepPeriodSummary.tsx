"use client";

import Link from "next/link";
import { useCallback } from "react";
import { Disclosure } from "@/components/Disclosure";
import { IconBarChart } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { PeriodPicker } from "@/components/PeriodPicker";
import { useDocumentLoad } from "@/lib/documents/useDocumentLoad";
import { loadPeriodMetrics } from "@/lib/prep/loadPeriodMetrics";
import { effortWords } from "@/lib/prep/effortWords";
import { periodFoldSummary } from "@/lib/periodFolds/periodFoldSummary";
import type { SpecialistModule } from "@/lib/prep/PeriodMetrics";
import { useMetricPeriod } from "@/lib/prep/useMetricPeriod";
import { PrepEffortGroup } from "./PrepEffortGroup";
import s from "./prep.module.css";

/**
 * What the user did over a period they pick (roadmap 9E-06): the preparation log (`ownLog`, when
 * it's on) and each section in `modules` (LeetCode problems, mock rounds), counted from their own
 * tables. Effort only: what came back (interviews held, offers) is Callbacks', so inputs and
 * outcomes stay on separate screens. Counts only: no ratio, rate, streak, target or comparison,
 * and an empty period reads "Nothing logged". A closed fold: the counts are for looking back,
 * never something due now, so its row carries the gist.
 */
export function PrepPeriodSummary({ modules, ownLog = true, today }: { modules: readonly SpecialistModule[]; ownLog?: boolean; today: string }) {
  const picker = useMetricPeriod(today, "week");
  const { period } = picker;
  const moduleKey = modules.join(",");
  const load = useCallback(
    () => loadPeriodMetrics({ from: period.from, to: period.to }, moduleKey ? (moduleKey.split(",") as SpecialistModule[]) : [], { today }),
    [period.from, period.to, moduleKey, today],
  );
  const { result, stale, reload } = useDocumentLoad(load);

  const summary = !result ? "Loading…"
    : result.status === "failed" ? "Couldn’t load"
    : result.status !== "ready" ? "Not available yet"
    : periodFoldSummary(picker.choice, period, effortWords(result.data.effort, { ownLog }));

  return (
    <Disclosure icon={<IconBarChart size={18} />} title="What you did" label="What you did" summary={summary}>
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
            <PrepEffortGroup effort={result.data.effort} ownLog={ownLog} />
          </div>
          <p className={s.note}>What came back, such as interviews held, is on <Link prefetch={false} className={s.link} href="/tabs/callbacks">Callbacks</Link>.</p>
        </>
      )}
    </Disclosure>
  );
}
