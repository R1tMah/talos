// No "use client": pure, so it's unit tested.

import { documentNameFromFile } from "./documentNameFromFile";
import type { DocumentKind, LegacyDocumentFile } from "./LibraryDocument";

/** What "Add to library" starts with for a file already on an application: a resume PDF is a Resume, anything else Other; named after the file. */
export function legacyCopyDefaults(f: Pick<LegacyDocumentFile, "sourceTable" | "fileName">): { kind: DocumentKind; name: string } {
  return { kind: f.sourceTable === "application_resumes" ? "resume" : "other", name: documentNameFromFile(f.fileName) };
}
