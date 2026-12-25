// No "use client": pure, so it's unit tested.

import type { Contact } from "./Contact";

/** "Role · Organization", either alone, or "" when neither is set. */
export const contactSubtitle = (c: Pick<Contact, "organization" | "role">) => [c.role, c.organization].filter(Boolean).join(" · ");
