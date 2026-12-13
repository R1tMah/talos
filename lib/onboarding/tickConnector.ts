/**
 * Idempotently records `'connector'` in `onboarding.checklist_done` when the user approves
 * OAuth consent or completes an `/api/mcp` request. Best effort: a missing RPC or transient
 * write failure never breaks OAuth or MCP responses.
 */
export async function tickConnector(db: unknown): Promise<boolean> {
  const rpc = (db as { rpc?: (fn: string, args: unknown) => Promise<{ data?: { status?: string } | null; error?: unknown }> } | null)?.rpc;
  if (typeof rpc !== "function") return false;
  try {
    const { data, error } = await rpc.call(db, "update_onboarding", { p_changes: { checklist_tick: ["connector"] } });
    return !error && data?.status === "saved";
  } catch {
    return false;
  }
}
