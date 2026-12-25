// No "use client": pure, so it's unit tested.

import type { ContactFollowUp } from "../contacts/Contact";
import { followUpDue } from "../contacts/followUpDue";
import { firstLine } from "../jobFolds/firstLine";

/** The Follow-up fold's closed row, "Email Ana · Due Dec 30", open by itself when due today or overdue. */
export function followUpFold(f: Pick<ContactFollowUp, "body" | "due"> | null, today: string) {
  if (!f) return { summary: "None set", open: false };
  return { summary: `${firstLine(f.body)} · ${followUpDue(f.due, today)}`, open: f.due != null && f.due <= today };
}
