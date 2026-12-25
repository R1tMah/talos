// No "use client": pure, so it's unit tested.

import type { DocumentVersion, LibraryDocument } from "./LibraryDocument";

export type VersionAction = "open" | "download" | "make-working" | "use-for-jobs" | "label" | "duplicate" | "archive" | "unarchive" | "remove";

/**
 * What a version's row offers, in the order shown. Only a file downloads. The working copy can't
 * be made it again, and an archived version can't become it until unarchived (the database
 * refuses it), so neither offers Make working copy. Use for jobs, like the job page's picker,
 * offers only versions that aren't archived.
 */
export function versionActions(doc: Pick<LibraryDocument, "workingCopy">, v: Pick<DocumentVersion, "id" | "format" | "archived">): VersionAction[] {
  return [
    "open",
    ...(v.format === "file" ? (["download"] as const) : []),
    ...(!v.archived && doc.workingCopy?.id !== v.id ? (["make-working"] as const) : []),
    ...(!v.archived ? (["use-for-jobs"] as const) : []),
    "label",
    "duplicate",
    v.archived ? "unarchive" : "archive",
    "remove",
  ];
}
