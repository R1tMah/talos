// No "use client": pure, so it's unit tested.

import type { ContactKind } from "./Contact";
import type { ContactFields } from "./contactsApi";

export type ContactForm = Record<"name" | "organization" | "role" | "kind" | "email" | "phone" | "link" | "notes", string>;

/**
 * What the add/edit sheet sends: short fields trimmed, blank ones as none. Notes are the user's
 * words exactly as typed (only all-blank notes become none).
 */
export function contactFieldsFrom(f: ContactForm): ContactFields {
  const opt = (v: string) => v.trim() || null;
  return {
    name: f.name.trim(), organization: opt(f.organization), role: opt(f.role), kind: (f.kind || null) as ContactKind | null,
    email: opt(f.email), phone: opt(f.phone), link: opt(f.link), notes: f.notes.trim() ? f.notes : null,
  };
}
