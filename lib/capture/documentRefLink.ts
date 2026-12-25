// No "use client": pure, so it's unit tested.

import { defaultDocumentUse } from "../documents/defaultDocumentUse";
import type { DocumentUse } from "../documents/LibraryDocument";
import type { DocumentRef } from "./Capture";

/**
 * link_document_version's arguments for a reference and the job it goes to (contract §1):
 * the job's own record id (application or to-apply, either resolves to the opportunity), and
 * submitted once the job is applied, intended while it's saved, unless the user chose.
 */
export const documentRefLink = (ref: DocumentRef, job: { kind: "application" | "reminder"; id: string }, use?: DocumentUse) => ({
  recordId: job.id,
  versionId: ref.id,
  use: use ?? defaultDocumentUse(job.kind),
});
