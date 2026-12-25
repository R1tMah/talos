// No "use client": pure, so it's unit tested.

import type { Database } from "../database.types";
import type { ContactLink } from "./Contact";

export function contactLinkFrom(r: Database["public"]["Tables"]["contact_opportunities"]["Row"]): ContactLink {
  return { id: r.id, contactId: r.contact_id, opportunityId: r.opportunity_id, relationship: r.relationship, created: r.created_at };
}
