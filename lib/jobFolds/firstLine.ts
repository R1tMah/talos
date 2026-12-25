// No "use client": pure, so it's unit tested.

/** The first line with any text, trimmed: a saved job description's closed-row summary. */
export const firstLine = (text: string) => text.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
