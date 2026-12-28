/** A journal name as a person reads it: case, width and stray spaces don't count. */
export const normalizeJournalName = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
