import type { CaptureSource } from "./CaptureSource";

/**
 * A library document's exact version chosen for a job (contract §1, 9G-05): linked to the job
 * with link_document_version once the job exists, as intended or submitted. The extension's
 * resume PDF is not one: it arrives as bytes after the save (contract §6).
 */
export type DocumentRef = { kind: "document_version"; id: string };

/** One job as every capture path hands it over (contract §1). Built only by normalizeCapture. */
export interface Capture {
  employer: string;
  role: string;
  url: string;
  description: string;
  location: string;
  employmentType: string;
  source: CaptureSource;
  documentRef: DocumentRef | null;
}
