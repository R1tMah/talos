// No "use client": pure, so it's unit tested.

import { fmtFullDay, toISO } from "../date";
import { linkHost, typeWord } from "../jobAttachments";
import { fmtBytes } from "../resume";
import type { DocumentVersion } from "./LibraryDocument";

/**
 * A version's second line: "PDF · 120 KB · Dec 3, 2026", or "Link · example.com · Dec 3, 2026".
 * The file name joins it when a label is shown as the title, so the file is never hidden.
 */
export function versionMeta(v: Pick<DocumentVersion, "format" | "label" | "fileName" | "fileType" | "bytes" | "url" | "created">): string {
  const day = fmtFullDay(toISO(new Date(v.created)));
  if (v.format === "link") return ["Link", v.url ? linkHost(v.url) : "", day].filter(Boolean).join(" · ");
  const name = v.label?.trim() ? v.fileName : null;
  return [name, typeWord(v.fileType), v.bytes != null ? fmtBytes(v.bytes) : "", day].filter(Boolean).join(" · ");
}
