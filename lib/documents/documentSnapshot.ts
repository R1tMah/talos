// No "use client": pure, so it's unit tested.

import type { DocumentKind, DocumentVersion, LibraryDocument } from "./LibraryDocument";

/** What an application keeps of a version when it's linked. */
export type DocumentSnapshot = {
  documentName: string;
  documentKind: DocumentKind;
  versionLabel: string | null;
  format: "file" | "link";
  path: string | null;
  fileName: string | null;
  fileType: string | null;
  bytes: number | null;
  url: string | null;
};

/**
 * The snapshot a link takes, as the database's opportunity_document_guard takes it at insert
 * (the database's copy is the one stored). For showing a link before the write returns.
 */
export const documentSnapshot = (doc: Pick<LibraryDocument, "name" | "kind">, v: DocumentVersion): DocumentSnapshot => ({
  documentName: doc.name,
  documentKind: doc.kind,
  versionLabel: v.label,
  format: v.format,
  path: v.path,
  fileName: v.fileName,
  fileType: v.fileType,
  bytes: v.bytes,
  url: v.url,
});
