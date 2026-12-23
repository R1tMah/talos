// No "use client": pure, so it's unit tested.

import { fmtDay, toISO } from "../date";
import { linkHost } from "../jobAttachments";
import type { DocumentVersion } from "./LibraryDocument";

/** One version as a picker lists it: its label or file name, the day added, and whether it's the working copy or archived. */
export function versionChoiceLabel(v: DocumentVersion, workingCopyId: string | null): string {
  const name = v.label ?? (v.format === "link" ? (v.url ? linkHost(v.url) : "Link") : v.fileName ?? "File");
  return [name, fmtDay(toISO(new Date(v.created))), v.id === workingCopyId ? "working copy" : "", v.archived ? "archived" : ""].filter(Boolean).join(" · ");
}
