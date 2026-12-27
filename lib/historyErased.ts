/**
 * Whether an actions row's snapshots were erased when its account's journals were made private
 * (forget_private_journal_history marks both). undo_action refuses those as a conflict, since the
 * snapshot can never equal the row; callers use this to say why.
 */
export function historyErased(action: { before?: unknown; after?: unknown } | null | undefined): boolean {
  const marked = (s: unknown) => !!s && typeof s === "object" && (s as Record<string, unknown>).private_erased === true;
  return !!action && (marked(action.before) || marked(action.after));
}
