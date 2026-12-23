"use client";

import type { StageRow } from "@/lib/opportunity/OpportunityV1";
import type { ListRow } from "@/lib/ownerLists";
import { STAGE_OPTIONS, type StageOption } from "@/lib/recruiting/STAGE_OPTIONS";
import { stageOptionOf } from "@/lib/recruiting/stageOptionOf";
import { statusStageOf } from "@/lib/recruiting/statusStageOf";

/**
 * One status's stage, in plain words, as a picker: the user's choice, else its starting key's
 * stage, else "Choose a stage". Never guessed from the status's name.
 */
export function StatusStageSelect({ row, list, choices, disabled, onPick }: {
  row: ListRow;
  list: readonly ListRow[];
  choices: readonly StageRow[];
  disabled: boolean;
  onPick: (option: StageOption) => void;
}) {
  const { stage, closureReason } = statusStageOf(row, list, choices);
  const current = stageOptionOf(stage, closureReason);
  return (
    <label className={current ? "status-stage" : "status-stage status-stage-unset"}>
      <span className="faint">Stage</span>
      <select
        className="row-select"
        aria-label={`Stage for ${row.name}`}
        value={current?.id ?? ""}
        disabled={disabled}
        onChange={(e) => {
          const option = STAGE_OPTIONS.find((o) => o.id === e.target.value);
          if (option) onPick(option);
        }}
      >
        {!current && <option value="" disabled>Choose a stage</option>}
        {STAGE_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </label>
  );
}
