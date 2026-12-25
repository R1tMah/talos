// No "use client": pure, so it's unit tested.

import type { Contact } from "./Contact";
import { foldText } from "./foldText";

export interface DuplicateContact {
  contact: Contact;
  sameName: boolean;
  /** Both have an organization and it's the same. */
  sameOrganization: boolean;
  sameEmail: boolean;
}

/**
 * Contacts the one about to be added may already be, so the screen can offer "use the existing
 * contact" first. Never merges or hides anything: the user decides. A match is the same email,
 * or the same name (accents, case and spacing ignored) unless both have different organizations.
 * Same email first, then same name and organization, then same name only; archived contacts are
 * included (the caller passes what isn't removed).
 */
export function findDuplicateContacts(input: { name: string; organization?: string | null; email?: string | null }, contacts: readonly Contact[]): DuplicateContact[] {
  const name = foldText(input.name);
  const org = foldText(input.organization);
  const email = (input.email ?? "").trim().toLowerCase();
  const out: DuplicateContact[] = [];
  for (const c of contacts) {
    const theirOrg = foldText(c.organization);
    const sameEmail = !!email && (c.email ?? "").trim().toLowerCase() === email;
    const sameName = !!name && foldText(c.name) === name;
    const sameOrganization = !!org && theirOrg === org;
    const orgsDiffer = !!org && !!theirOrg && !sameOrganization;
    if (sameEmail || (sameName && !orgsDiffer)) out.push({ contact: c, sameName, sameOrganization, sameEmail });
  }
  const rank = (d: DuplicateContact) => (d.sameEmail ? 0 : d.sameOrganization ? 1 : 2);
  return out.sort((a, b) => rank(a) - rank(b));
}
