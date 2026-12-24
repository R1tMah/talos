import type { CustomKind } from "./types";

/** A custom section's entry kind for a title, tidied as the database stores it (resume_kind): whitespace collapsed and trimmed. */
export function customKind(title: string): CustomKind {
  return `custom:${title.replace(/\s+/g, " ").trim()}`;
}
