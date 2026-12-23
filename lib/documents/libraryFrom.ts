// No "use client": pure, so it's unit tested.

import type { Database } from "../database.types";
import { documentVersionFrom } from "./documentVersionFrom";
import type { DocumentKind, LibraryDocument } from "./LibraryDocument";

type Tables = Database["public"]["Tables"];

/**
 * The library from its rows: removed documents and versions left out, each document with its
 * live versions newest first, newest-changed document first. A working copy that points at a
 * version no longer live (an Undo of one step of a multi-step write can leave that) reads as none.
 */
export function libraryFrom(docs: Tables["documents"]["Row"][], versions: Tables["document_versions"]["Row"][]): LibraryDocument[] {
  const byDoc = new Map<string, Tables["document_versions"]["Row"][]>();
  for (const v of versions) {
    if (v.deleted_at) continue;
    byDoc.set(v.document_id, [...(byDoc.get(v.document_id) ?? []), v]);
  }
  return docs
    .filter((d) => !d.deleted_at)
    .map((d) => {
      const live = (byDoc.get(d.id) ?? [])
        .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id))
        .map(documentVersionFrom);
      return {
        id: d.id,
        kind: d.kind as DocumentKind,
        name: d.name,
        workingCopy: live.find((v) => v.id === d.current_version_id) ?? null,
        versions: live,
        archived: d.archived_at !== null,
        created: d.created_at,
        updated: d.updated_at,
      };
    })
    .sort((a, b) => b.updated.localeCompare(a.updated) || a.id.localeCompare(b.id));
}
