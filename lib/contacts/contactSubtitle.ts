// No "use client": pure, so it's unit tested.

import type { Contact } from "./Contact";

/** "Recruiter · Acme", either part alone, or null when the contact has neither. */
export const contactSubtitle = (c: Pick<Contact, "role" | "organization">) => [c.role, c.organization].filter(Boolean).join(" · ") || null;
