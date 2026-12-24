import type { EntryKind } from "./types";

/** Whether a stored kind is one resume_kind_ok() accepts (a custom title of 1 to 100 characters, already tidied). */
export function isEntryKind(v: unknown): v is EntryKind {
  if (v === "experience" || v === "project" || v === "education" || v === "certification") return true;
  if (typeof v !== "string" || !v.startsWith("custom:")) return false;
  const title = v.slice("custom:".length);
  return title.length >= 1 && title.length <= 100 && title === title.replace(/\s+/g, " ").trim();
}
