// No "use client": pure, so it's unit tested.

import type { Database } from "../database.types";
import type { DocumentVersion } from "./LibraryDocument";

type Row = Database["public"]["Tables"]["document_versions"]["Row"];

export const documentVersionFrom = (r: Row): DocumentVersion => ({
  id: r.id,
  documentId: r.document_id,
  format: r.format === "link" ? "link" : "file",
  source: r.source as DocumentVersion["source"],
  label: r.label,
  path: r.file_path,
  fileName: r.file_name,
  fileType: r.file_type,
  bytes: r.file_bytes,
  url: r.url,
  duplicatedFromId: r.duplicated_from_id,
  copiedFrom: r.copied_from_table && r.copied_from_id
    ? { table: r.copied_from_table as "application_resumes" | "job_attachments", id: r.copied_from_id }
    : null,
  archived: r.archived_at !== null,
  created: r.created_at,
});
