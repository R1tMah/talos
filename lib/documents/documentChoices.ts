// No "use client": pure, so it's unit tested.

import { DOCUMENT_KINDS } from "./DOCUMENT_KINDS";
import type { LibraryDocument } from "./LibraryDocument";

/**
 * The documents a file can be added to as a new version, for a picker: archived ones are left
 * out (as in every picker), `except` too (the document it's already in), by kind then name.
 */
export function documentChoices(documents: readonly LibraryDocument[], except?: string): LibraryDocument[] {
  const order = (d: LibraryDocument) => DOCUMENT_KINDS.findIndex((k) => k.key === d.kind);
  return documents
    .filter((d) => !d.archived && d.id !== except)
    .sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}
