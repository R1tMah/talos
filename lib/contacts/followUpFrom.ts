// No "use client": pure, so it's unit tested.

import type { ContactFollowUp } from "./Contact";

export interface ReminderRow {
  id: string;
  body: string;
  due_date: string | null;
  surface_date: string | null;
  done_at: string | null;
  deleted_at: string | null;
}

/**
 * The contact's next planned follow-up: the reminder it points at, only while open. Done
 * (from Reminders, EOD, chat or MCP) or dismissed means none, with no change to the contact.
 */
export function followUpFrom(reminderId: string | null, reminders: ReadonlyMap<string, ReminderRow>): ContactFollowUp | null {
  const r = reminderId ? reminders.get(reminderId) : undefined;
  if (!r || r.done_at || r.deleted_at) return null;
  return { id: r.id, body: r.body, due: r.due_date, surface: r.surface_date };
}
