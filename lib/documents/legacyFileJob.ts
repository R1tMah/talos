// No "use client": pure, so it's unit tested.

import { opportunityHref } from "../opportunity/opportunityHref";
import type { LegacyDocumentFile } from "./LibraryDocument";

/** The job a file already on an application belongs to: "Acme · Nurse" and its page. */
export function legacyFileJob(f: Pick<LegacyDocumentFile, "company" | "position" | "applicationId" | "toApplyId">): { title: string; href: string | null } {
  return {
    title: [f.company, f.position].filter((s) => s?.trim()).join(" · ") || "A job",
    href: f.applicationId || f.toApplyId ? opportunityHref(f) : null,
  };
}
