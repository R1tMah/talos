// No "use client": pure, so it's unit tested.

import type { DocumentUse } from "./LibraryDocument";

/** What a document chosen on a job records by default: sent, once the job is applied; meant to send, while it's saved. */
export const defaultDocumentUse = (job: "application" | "reminder"): DocumentUse => (job === "application" ? "submitted" : "intended");
