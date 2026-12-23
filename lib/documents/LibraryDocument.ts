// The document library's shapes (docs/recruiting/document-library-contract.md). Types only;
// libraryFrom, opportunityDocumentFrom and legacyDocumentFileFrom build them from rows.

export type DocumentKind = "resume" | "cv" | "cover_letter" | "portfolio" | "other";

/** Whether a link records the version the user means to send, or the one they sent. */
export type DocumentUse = "intended" | "submitted";

/** One immutable version: a file in the 'documents' bucket, or a link. */
export interface DocumentVersion {
  id: string;
  documentId: string;
  format: "file" | "link";
  /** 'builder' is reserved for 9D; nothing in 9C writes it. */
  source: "upload" | "link" | "duplicate" | "legacy_copy" | "builder";
  /** The user's own label ("Fall 2026"), or null. The only content-like field that can change. */
  label: string | null;
  /** file: its place in the 'documents' bucket (a duplicate shares its original's). */
  path: string | null;
  /** file: its own name when uploaded; the download name. */
  fileName: string | null;
  fileType: string | null;
  bytes: number | null;
  /** link: its address. */
  url: string | null;
  duplicatedFromId: string | null;
  copiedFrom: { table: "application_resumes" | "job_attachments"; id: string } | null;
  archived: boolean;
  created: string;
}

/** A user-named library item with its live versions, newest first. */
export interface LibraryDocument {
  id: string;
  kind: DocumentKind;
  name: string;
  /** The working copy, or null when it has none (or it points at a version no longer live). */
  workingCopy: DocumentVersion | null;
  /** Live versions (archived included, flagged), newest first. */
  versions: DocumentVersion[];
  archived: boolean;
  created: string;
  updated: string;
}

/**
 * An application's reference to one version, as the user saw it when linking. Show the
 * snapshot fields, never the library's current name or label: later renames, a new working
 * copy, archiving or removing the version don't change what a past application used.
 */
export interface OpportunityDocument {
  id: string;
  opportunityId: string;
  versionId: string;
  documentId: string;
  use: DocumentUse;
  submittedAt: string | null;
  documentName: string;
  documentKind: DocumentKind;
  versionLabel: string | null;
  format: "file" | "link";
  path: string | null;
  fileName: string | null;
  fileType: string | null;
  bytes: number | null;
  url: string | null;
  linked: string;
}

/** A resume PDF or job attachment file already on an application, listed read-only. */
export interface LegacyDocumentFile {
  sourceTable: "application_resumes" | "job_attachments";
  sourceId: string;
  bucket: "resumes" | "job-attachments";
  path: string;
  fileName: string;
  fileType: string | null;
  bytes: number | null;
  created: string;
  opportunityId: string | null;
  applicationId: string | null;
  toApplyId: string | null;
  company: string | null;
  position: string | null;
  /** A live library version already copied from it, or null. */
  copiedVersionId: string | null;
}
