// No "use client": pure, so it's unit tested.

import { DOCUMENT_KINDS } from "./DOCUMENT_KINDS";
import type { DocumentKind, DocumentVersion, LibraryDocument } from "./LibraryDocument";

export type PickerDocument = {
  document: LibraryDocument;
  /** What the picker selects first: the working copy, else the newest unarchived version; null when there's none. */
  defaultVersion: DocumentVersion | null;
  /** Every version that can be linked: unarchived newest first, then archived ones (shown as archived). */
  choices: DocumentVersion[];
};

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
    documents: library
      .filter((d) => d.kind === key && !d.archived)
      .map((document) => {
        const open = document.versions.filter((v) => !v.archived);
        return {
          document,
          defaultVersion: document.workingCopy && !document.workingCopy.archived ? document.workingCopy : open[0] ?? null,
          choices: [...open, ...document.versions.filter((v) => v.archived)],
        };
      }),
  })).filter((g) => g.documents.length > 0);
}
