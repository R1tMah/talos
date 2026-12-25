// No "use client": pure, so it's unit tested.

import type { ContactListItem } from "./Contact";
import { searchContacts } from "./searchContacts";

/**
 * The Contacts list as shown: the current contacts or the archived ones, then those matching
 * every word of the search (name, organization, role or notes), in the loader's order (by name).
 */
export function filterContacts(items: readonly ContactListItem[], query: string, view: "current" | "archived"): ContactListItem[] {
  const shown = items.filter((i) => i.contact.archived === (view === "archived"));
  return searchContacts(shown, query, (i) => i.contact);
}
