// No "use client": pure, so it's unit tested.

import type { Database } from "../database.types";
import type { DocumentKind, OpportunityDocument } from "./LibraryDocument";

type Row = Database["public"]["Tables"]["opportunity_documents"]["Row"];

/** A link as the application shows it: the snapshot, never the library's current values. */
export const opportunityDocumentFrom = (r: Row): OpportunityDocument => ({
  id: r.id,
  opportunityId: r.opportunity_id,
  versionId: r.version_id,
  documentId: r.document_id,
  use: r.use === "submitted" ? "submitted" : "intended",
  submittedAt: r.submitted_at,
  documentName: r.document_name,
  documentKind: r.document_kind as DocumentKind,
  versionLabel: r.version_label,
  format: r.format === "link" ? "link" : "file",
  path: r.file_path,
  fileName: r.file_name,
  fileType: r.file_type,
  bytes: r.file_bytes,
  url: r.url,
  linked: r.created_at,
});
