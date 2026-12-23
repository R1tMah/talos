// No "use client": pure, so it's unit tested.

import { DOCUMENT_KINDS } from "./DOCUMENT_KINDS";
import type { DocumentKind, LibraryDocument } from "./LibraryDocument";
import { pickerDocument, type PickerDocument } from "./pickerDocument";

export type PickerGroup = { kind: DocumentKind; label: string; documents: PickerDocument[] };

/**
 * The job page's "Add document" choices: the library's unarchived documents by kind, in
 * DOCUMENT_KINDS order, each document in the library's order (most recently changed first).
 * Kinds with no document are left out.
 */
export function pickerGroups(library: LibraryDocument[]): PickerGroup[] {
  return DOCUMENT_KINDS.map(({ key, label }) => ({
    kind: key,
    label,
    documents: library.filter((d) => d.kind === key && !d.archived).map(pickerDocument),
  })).filter((g) => g.documents.length > 0);
}
