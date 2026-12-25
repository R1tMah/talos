// No "use client": pure, so it's unit tested.

import { followUpDue } from "../contacts/followUpDue";

/** The Next action fold's closed row, open by itself only when the action is due today or overdue. */
export function nextActionFold(action: { body: string; due: string | null } | null, today: string) {
  if (!action) return { summary: "None set", open: false };
  return { summary: `${action.body} · ${followUpDue(action.due, today)}`, open: action.due != null && action.due <= today };
}
