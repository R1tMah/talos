"use client";

import { effortWords } from "@/lib/prep/effortWords";
import type { EffortMetrics } from "@/lib/prep/PeriodMetrics";
import { prepActivityLines } from "@/lib/prep/prepActivityLines";
import s from "./prep.module.css";

/**
 * What was done: the preparation log's count and minutes, per activity, amounts (when `ownLog`,
 * the log, is on), then each section's count (LeetCode problems, mock rounds) apart.
 */
export function PrepEffortGroup({ effort, ownLog = true }: { effort: EffortMetrics; ownLog?: boolean }) {
  const words = effortWords(effort, { ownLog });
  const [first, ...specialist] = ownLog || effort.nothingLogged ? words : [null, ...words];
  const { activities, amounts } = prepActivityLines(effort);
  return (
    <div className={s.group}>
      <h3>What you did</h3>
      {first && (
        <ul className={s.lines}>
          <li>{first}</li>
          {ownLog && activities.map((l) => <li key={l}>{l}</li>)}
        </ul>
      )}
      {ownLog && amounts.length > 0 && (
        <>
          <p className={s.sub}>Amounts</p>
          <ul className={s.lines}>{amounts.map((l) => <li key={l}>{l}</li>)}</ul>
        </>
      )}
      {specialist.length > 0 && (
        <>
          <p className={s.sub}>Practice</p>
          <ul className={s.lines}>{specialist.map((l) => <li key={l}>{l}</li>)}</ul>
        </>
      )}
      <p className={s.note}>Only what was logged.</p>
    </div>
  );
}
