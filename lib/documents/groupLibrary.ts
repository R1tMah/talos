// No "use client": pure, so it's unit tested.

import { DOCUMENT_KINDS } from "./DOCUMENT_KINDS";
import type { DocumentKind, LibraryDocument } from "./LibraryDocument";

export interface LibraryGroup {
  kind: DocumentKind;
  label: string;
  documents: LibraryDocument[];
}

/**
 * The library screen's sections: documents in use by kind, in DOCUMENT_KINDS order (a kind with
 * none is left out), and archived ones apart. Each keeps the order it came in (most recently
 * changed first, from loadDocumentLibrary).
 */
export function groupLibrary(documents: readonly LibraryDocument[]): { groups: LibraryGroup[]; archived: LibraryDocument[] } {
  const live = documents.filter((d) => !d.archived);
  return {
    groups: DOCUMENT_KINDS.map((k) => ({ kind: k.key, label: k.label, documents: live.filter((d) => d.kind === k.key) })).filter((g) => g.documents.length > 0),
    archived: documents.filter((d) => d.archived),
  };
}
