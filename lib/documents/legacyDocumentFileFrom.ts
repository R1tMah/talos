// No "use client": pure, so it's unit tested.

import type { Database } from "../database.types";
import type { LegacyDocumentFile } from "./LibraryDocument";

type Row = Database["public"]["Functions"]["list_legacy_document_files"]["Returns"][number];

export const legacyDocumentFileFrom = (r: Row): LegacyDocumentFile => ({
  sourceTable: r.source_table === "job_attachments" ? "job_attachments" : "application_resumes",
  sourceId: r.source_id,
  bucket: r.bucket === "job-attachments" ? "job-attachments" : "resumes",
  path: r.path,
  fileName: r.file_name,
  fileType: r.file_type,
  bytes: r.file_bytes,
  created: r.created_at,
  opportunityId: r.opportunity_id,
  applicationId: r.application_id,
  toApplyId: r.to_apply_id,
  company: r.company,
  position: r.position,
  copiedVersionId: r.copied_version_id,
});
