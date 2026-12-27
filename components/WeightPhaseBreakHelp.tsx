"use client";

import { WEIGHT_ADD_ITEMS } from "@/lib/weightAddItems";

const about = (kind: "phase" | "break") => WEIGHT_ADD_ITEMS.find((i) => i.kind === kind)!.about;

/**
 * Under the chart's legend while there are no phases or no breaks yet: what each is and where
 * it's added and edited. Gone once there's one of each; the Add menu keeps the same lines.
 */
export function WeightPhaseBreakHelp({ phases, breaks }: { phases: number; breaks: number }) {
  if (phases && breaks) return null;
  return (
    <div className="weight-help">
      {!phases && (
        <p>
          <strong>No phases yet.</strong> {about("phase")} Add one with Add; tap it on the chart or in Timeline to see or edit it.
        </p>
      )}
      {!breaks && (
        <p>
          <strong>No breaks yet.</strong> {about("break")} Add one with Add; tap it on the chart or in History to see or edit it.
        </p>
      )}
    </div>
  );
}
