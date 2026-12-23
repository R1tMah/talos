import type { StageRow } from "../opportunity/OpportunityV1";
import { readStageChoices } from "./readStageChoices";

export type StageChoice = StageRow;

/** The user's stage choices; none on a database without the table yet. Null when the read failed. */
export async function loadStageChoices(): Promise<StageChoice[] | null> {
  return (await readStageChoices())?.choices ?? null;
}
