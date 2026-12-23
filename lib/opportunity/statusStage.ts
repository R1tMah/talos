import type { ClosureReason, OpportunityStage, StageRow, StatusRow } from "./OpportunityV1";

const BY_KEY: Record<string, OpportunityStage> = { applied: "applied", oa: "assessment", interview: "interview", offer: "offer", rejected: "closed" };

/**
 * A status's stage and closure reason, as public.status_stage() gives them: the user's choice
 * when they made one, else the starting status's by its key, else none. Never guessed from the
 * status's words. A removed status keeps its stage, for the applications still on it.
 */
export function statusStage(
  status: string,
  statuses: readonly StatusRow[],
  stages: readonly StageRow[],
): { stage: OpportunityStage | null; closureReason: ClosureReason | null } {
  const want = status.trim().toLowerCase();
  const row = statuses
    .filter((s) => s.name.toLowerCase() === want)
    .sort((a, b) => (a.deleted_at === null ? -1 : b.deleted_at === null ? 1 : b.deleted_at.localeCompare(a.deleted_at)))[0];
  if (!row) return { stage: null, closureReason: null };
  const chosen = stages.find((c) => c.status_id === row.id && c.deleted_at === null);
  if (chosen?.stage) return { stage: chosen.stage as OpportunityStage, closureReason: (chosen.closure_reason as ClosureReason | null) ?? null };
  return { stage: (row.key && BY_KEY[row.key]) || null, closureReason: row.key === "rejected" ? "rejected" : null };
}
