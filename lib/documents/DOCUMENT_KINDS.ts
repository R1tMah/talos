import type { DocumentKind } from "./LibraryDocument";

/** The kinds, in the order a picker lists them, with the word the screens show. Mirrors the migration's check. */
export const DOCUMENT_KINDS: readonly { key: DocumentKind; label: string }[] = [
  { key: "resume", label: "Resume" },
  { key: "cv", label: "CV" },
  { key: "cover_letter", label: "Cover letter" },
  { key: "portfolio", label: "Portfolio" },
  { key: "other", label: "Other" },
];
