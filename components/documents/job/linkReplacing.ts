"use client";

import { announceDocumentWrite } from "@/lib/documents/announceDocumentWrite";
import { documentsApi } from "@/lib/documents/documentsApi";
import { documentWriteError } from "@/lib/documents/documentWriteError";
import type { DocumentUse, OpportunityDocument } from "@/lib/documents/LibraryDocument";
import { mergeDocumentWrites } from "@/lib/documents/mergeDocumentWrites";
import type { DocumentWriteSaved } from "@/lib/documents/parseDocumentWrite";

/**
 * Links a version to a job, then unlinks the links it replaces, with one toast whose Undo
 * reverts all of it (and `prior`, the upload that made the version, when there was one).
 * Linking first means a failure part way never leaves the job without the document. Returns
 * the line to show when something didn't save, else null.
 */
export async function linkReplacing(
  recordId: string,
  versionId: string,
  use: DocumentUse,
  replaces: OpportunityDocument[],
  text: string,
  prior?: { write: DocumentWriteSaved; text: string },
): Promise<string | null> {
  const linked = await documentsApi.link(recordId, versionId, use);
  if (linked.status !== "saved") {
    if (prior) announceDocumentWrite(prior.text, prior.write);
    return documentWriteError(linked);
  }
  const unlinked: DocumentWriteSaved[] = [];
  const kept: string[] = [];
  for (const r of replaces) {
    const u = await documentsApi.unlink(r.id);
    if (u.status === "saved") unlinked.push(u);
    else kept.push(r.documentName);
  }
  const writes = prior ? [prior.write, linked, ...unlinked] : [linked, ...unlinked];
  announceDocumentWrite(text, mergeDocumentWrites(writes[0], ...writes.slice(1)));
  return kept.length ? `Linked, but couldn't remove ${kept.join(", ")} from this job. Try removing it again.` : null;
}
