// No "use client": pure.

/** The first line with something on it, for a list's one-line preview of a debrief or update. */
export const firstLine = (s: string | null | undefined) => s?.split("\n").find((l) => l.trim());
