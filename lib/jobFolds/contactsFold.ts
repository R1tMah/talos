// No "use client": pure, so it's unit tested.

import type { OpportunityContact } from "../contacts/Contact";

/** The Contacts fold's closed row, "Jane Doe +1", open by itself when a contact's follow-up is due today or overdue. */
export function contactsFold(rows: readonly Pick<OpportunityContact, "contact" | "followUp">[], today: string) {
  if (!rows.length) return { summary: "None linked", open: false };
  const due = rows.some((r) => r.followUp?.due != null && r.followUp.due <= today);
  const names = rows.length > 1 ? `${rows[0].contact.name} +${rows.length - 1}` : rows[0].contact.name;
  return { summary: due ? `${names} · Follow-up due` : names, open: due };
}
