import type { CaptureSource } from "./CaptureSource";

/** A document library item or a resume PDF picked for this job (9G-05). Null for every path in v1. */
export type DocumentRef = { kind: "library_document" | "resume_pdf"; id: string };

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
