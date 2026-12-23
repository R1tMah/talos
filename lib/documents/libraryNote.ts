// No "use client": pure, so it's unit tested.

import type { LibraryDocument, OpportunityDocument } from "./LibraryDocument";

/**
 * A quiet line under a job's document when the library has moved on since it was linked, or
 * null. Never changes what the job shows as used: that's the link's snapshot.
 */
export function libraryNote(link: OpportunityDocument, library: LibraryDocument[] | null): string | null {
  if (!library) return null;
  const doc = library.find((d) => d.id === link.documentId);
  if (!doc) return "Removed from your library";
  const wc = doc.workingCopy;
  const since = doc.versions.find((v) => v.id === link.versionId)?.created ?? link.linked;
  if (wc && wc.id !== link.versionId && wc.created > since) return "Your library has a newer version";
  if (doc.archived) return "Archived in your library";
  return null;
}
