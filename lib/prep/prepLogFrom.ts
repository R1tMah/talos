// No "use client": pure, so it's unit tested.

import type { PrepActivityTypeRow, PrepEntryRow, PrepLog } from "./PrepEntry";

/** Rows as a PrepLog. Removed rows are skipped; an entry whose type can't be read keeps a neutral name. */
export function prepLogFrom(types: readonly PrepActivityTypeRow[], entries: readonly PrepEntryRow[]): PrepLog {
  const live = types.filter((t) => !t.deleted_at).sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at));
  const nameBy = new Map(types.map((t) => [t.id, t.name]));
  return {
    types: live.map((t) => ({ id: t.id, name: t.name, position: t.position, archived: t.archived_at != null })),
    entries: entries
      .filter((e) => !e.deleted_at)
      .sort((a, b) => b.logical_date.localeCompare(a.logical_date) || b.created_at.localeCompare(a.created_at))
      .map((e) => ({
        id: e.id,
        date: e.logical_date,
        typeId: e.activity_type_id,
        typeName: nameBy.get(e.activity_type_id) ?? "Activity",
        durationMinutes: e.duration_minutes,
        quantity: e.quantity == null ? null : Number(e.quantity),
        unit: e.unit,
        notes: e.notes,
        resources: e.resources,
        opportunityId: e.opportunity_id,
        createdAt: e.created_at,
      })),
  };
}
