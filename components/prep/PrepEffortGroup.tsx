"use client";

import { effortWords } from "@/lib/prep/effortWords";
import type { EffortMetrics } from "@/lib/prep/PeriodMetrics";
import { prepActivityLines } from "@/lib/prep/prepActivityLines";
import s from "./prep.module.css";

/** "What you logged": the general log's count and minutes, per activity, amounts, then specialist counts apart. */
export function PrepEffortGroup({ effort }: { effort: EffortMetrics }) {
  const [first, ...specialist] = effortWords(effort);
  const { activities, amounts } = prepActivityLines(effort);
  return (
    <div className={s.group}>
      <h3>What you logged</h3>
      <ul className={s.lines}>
        <li>{first}</li>
        {activities.map((l) => <li key={l}>{l}</li>)}
      </ul>
      {amounts.length > 0 && (
        <>
          <p className={s.sub}>Amounts</p>
          <ul className={s.lines}>{amounts.map((l) => <li key={l}>{l}</li>)}</ul>
        </>
      )}
      {specialist.length > 0 && (
        <>
          <p className={s.sub}>Software engineering trackers</p>
          <ul className={s.lines}>{specialist.map((l) => <li key={l}>{l}</li>)}</ul>
        </>
      )}
      <p className={s.note}>Only what was logged here.</p>
    </div>
  );
}
