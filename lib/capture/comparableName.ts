/** An employer or role as the duplicate rule compares it: NFKC, trimmed, spaces collapsed, lower case. */
export const comparableName = (s: string) => s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
