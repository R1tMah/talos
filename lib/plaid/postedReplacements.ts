/**
 * When a pending transaction posts, Plaid removes the pending one and adds the posted one under
 * a new id, naming the old id in pending_transaction_id. Pairs of { pending, posted } Plaid ids,
 * for the transactions this sync keeps (`kept`: the checking accounts' ids), so a spending entry
 * made from the pending one can follow it to the posted one.
 */
export function postedReplacements(
  txns: { transaction_id: string; account_id: string; pending_transaction_id?: string | null }[],
  kept: Set<string>,
): { pending: string; posted: string }[] {
  const seen = new Set<string>();
  const out: { pending: string; posted: string }[] = [];
  for (const t of txns) {
    const pending = t.pending_transaction_id;
    if (!pending || pending === t.transaction_id || !kept.has(t.account_id) || seen.has(pending)) continue;
    seen.add(pending);
    out.push({ pending, posted: t.transaction_id });
  }
  return out;
}
