/**
 * The account's live callbacks in the shape planCallbackImport compares against: each with
 * its debrief and the bodies of its live top-level updates, oldest first. Replies and deleted
 * updates aren't notes the import wrote, so they're left out.
 */
export function existingRounds(callbackRows, updateRows) {
  const notes = new Map();
  for (const u of [...updateRows].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    if (u.parent_id != null || u.deleted_at != null) continue;
    if (!notes.has(u.callback_id)) notes.set(u.callback_id, []);
    notes.get(u.callback_id).push(u.body);
  }
  return callbackRows
    .filter((c) => c.deleted_at == null && c.logical_date != null)
    .map((c) => ({ id: c.id, company: c.company, kind: c.kind, date: c.logical_date, debrief: c.debrief ?? "", applicationId: c.application_id ?? null,
      notes: notes.get(c.id) ?? [] }));
}
