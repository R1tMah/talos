// No "use client": pure, so it's unit tested.

import type { Database } from "../database.types";
import type { ContactInteraction, InteractionKind } from "./Contact";

export function interactionFrom(r: Database["public"]["Tables"]["contact_interactions"]["Row"]): ContactInteraction {
  return {
    id: r.id, contactId: r.contact_id, occurredOn: r.occurred_on, kind: r.kind as InteractionKind, summary: r.summary,
    opportunityId: r.opportunity_id, created: r.created_at,
  };
}
