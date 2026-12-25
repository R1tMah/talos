// No "use client": pure, so it's unit tested.

import type { Contact } from "../contacts/Contact";

/** The Details fold's closed row: "Recruiter · Acme", else the first way to reach them, else "None added". */
export function contactDetailsSummary(c: Pick<Contact, "role" | "organization" | "email" | "phone" | "link">) {
  const where = [c.role, c.organization].map((x) => x?.trim()).filter(Boolean).join(" · ");
  return where || [c.email, c.phone, c.link].map((x) => x?.trim()).find(Boolean) || "None added";
}
