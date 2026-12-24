/**
 * What every contacts loader returns. "unavailable": this database doesn't have contacts yet
 * (20261224220000_contacts not applied), so a screen hides them rather than fail. "failed": a
 * read failed; `reason` names the table or function, never a person.
 */
export type ContactLoad<T> = { status: "ready"; data: T } | { status: "unavailable" } | { status: "not_found" } | { status: "failed"; reason: string };
