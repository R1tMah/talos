// No "use client": pure, so it's unit tested.

/** Text as search and duplicate checks compare it: no accents, case or extra spacing ("José  Núñez" → "jose nunez"). */
export const foldText = (s: string | null | undefined) =>
  (s ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
