// No "use client": pure, so it's unit tested.

import type { ContactListItem } from "./Contact";
import { searchContacts } from "./searchContacts";

export interface JobContactPickerRow {
  item: ContactListItem;
  /** Already on this job: shown, but not offered again. */
  linked: boolean;
}

/**
 * "Add contact" on a job: the user's contacts matching `query`, by name as loaded. Archived
 * contacts stay out of pickers (they're still offered when a new one would duplicate them).
 */
export function jobContactPickerRows(all: readonly ContactListItem[], linkedContactIds: ReadonlySet<string>, query: string): JobContactPickerRow[] {
  const live = all.filter((i) => !i.contact.archived);
  return searchContacts(live, query, (i) => i.contact).map((item) => ({ item, linked: linkedContactIds.has(item.contact.id) }));
}
