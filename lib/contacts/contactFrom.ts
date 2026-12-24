// No "use client": pure, so it's unit tested.

import type { Database } from "../database.types";
import type { Contact, ContactKind } from "./Contact";

export function contactFrom(r: Database["public"]["Tables"]["contacts"]["Row"]): Contact {
  return {
    id: r.id, name: r.name, organization: r.organization, role: r.role, kind: r.kind as ContactKind | null,
    email: r.email, phone: r.phone, link: r.link, notes: r.notes, reminderId: r.reminder_id,
    archived: r.archived_at !== null, created: r.created_at, updated: r.updated_at,
  };
}
