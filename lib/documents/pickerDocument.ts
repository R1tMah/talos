// No "use client": pure, so it's unit tested.

import type { DocumentVersion, LibraryDocument } from "./LibraryDocument";

export type PickerDocument = {
  document: LibraryDocument;
  /** What a picker selects first: the working copy, else the newest unarchived version; null when there's none. */
  defaultVersion: DocumentVersion | null;
  /** Every version that can be linked: unarchived newest first, then archived ones (shown as archived). */
  choices: DocumentVersion[];
};

/** One document's choices in a picker. */
export function pickerDocument(document: LibraryDocument): PickerDocument {
  const open = document.versions.filter((v) => !v.archived);
  return {
    document,
    defaultVersion: document.workingCopy && !document.workingCopy.archived ? document.workingCopy : open[0] ?? null,
    choices: [...open, ...document.versions.filter((v) => v.archived)],
  };
}
