import type { ClosureReason, OpportunityStage, StageRow } from "../opportunity/OpportunityV1";
import { statusStage } from "../opportunity/statusStage";
import type { ListRow } from "../ownerLists";

/**
 * A row of the status list's stage: the user's choice (by status id, so it survives renames),
 * else its starting key's, else null (unclassified). The contract's statusStage over the list
 * as the editor holds it.
 */
export function statusStageOf(
  row: ListRow,
  list: readonly ListRow[],
  choices: readonly StageRow[],
): { stage: OpportunityStage | null; closureReason: ClosureReason | null } {
  // statusStage only asks whether a row is removed, and prefers the live one of a name.
  const statuses = list.map((c) => ({ id: c.id, name: c.name, key: c.key, deleted_at: c.removed ? "removed" : null }));
  if (!statuses.some((s) => s.id === row.id)) statuses.push({ id: row.id, name: row.name, key: row.key, deleted_at: row.removed ? "removed" : null });
  return statusStage(row.name, statuses, choices);
}
