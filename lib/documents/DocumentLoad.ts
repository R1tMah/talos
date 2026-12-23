/**
 * What every library loader returns. "unavailable": this database doesn't have the library
 * yet (20261223170000_document_library not applied), so a screen hides it rather than fail.
 * "failed": the read failed; `reason` names the table or function, never a document.
 */
export type DocumentLoad<T> = { status: "ready"; data: T } | { status: "unavailable" } | { status: "not_found" } | { status: "failed"; reason: string };
