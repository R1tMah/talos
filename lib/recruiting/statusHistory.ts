/** An actions row on `applications`, with only the status read out of each snapshot. */
export interface StatusAction {
  created_at: string;
  tool: string;
  undone_at: string | null;
  /** before->>status: null for an insert. */
  before_status: string | null;
  /** after->>status: null when nothing was written after (never for applications). */
  after_status: string | null;
}

/** An actions row on `application_statuses`: a rename, from one name to another. */
export interface StatusRename {
  created_at: string;
  before_name: string | null;
  after_name: string | null;
}

export type HistoryEntry =
  | { kind: "saved"; date: string }
  | { kind: "applied"; date: string; status: string | null }
  | { kind: "status"; at: string; from: string; to: string };

/**
 * An opportunity's status history, oldest first: the day it was saved, the day it was applied
 * (with the status it was logged as), then each change of status the user made. Undo and Redo
 * write their own actions rows, so those are skipped, as is any change that was undone.
 * Renaming a status rewrites every application on it in the same transaction (one timestamp);
 * that's the label changing, not the application, so it's left out too.
 */
export function statusHistory({ savedOn, appliedOn, actions, renames }: {
  savedOn: string | null;
  appliedOn: string | null;
  actions: readonly StatusAction[];
  renames: readonly StatusRename[];
}): HistoryEntry[] {
  const live = actions.filter((a) => a.undone_at === null && a.tool !== "undo" && a.tool !== "redo");
  const isRename = (a: StatusAction) =>
    renames.some((r) => r.created_at === a.created_at && r.before_name === a.before_status && r.after_name === a.after_status);
  const changes = live
    .filter((a) => a.before_status !== null && a.after_status !== null && a.before_status !== a.after_status && !isRename(a))
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((a): HistoryEntry => ({ kind: "status", at: a.created_at, from: a.before_status!, to: a.after_status! }));
  const created = live.find((a) => a.before_status === null);
  return [
    ...(savedOn ? [{ kind: "saved" as const, date: savedOn }] : []),
    ...(appliedOn ? [{ kind: "applied" as const, date: appliedOn, status: created?.after_status ?? null }] : []),
    ...changes,
  ];
}
