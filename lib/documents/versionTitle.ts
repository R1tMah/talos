// No "use client": pure, so it's unit tested.

import { linkHost } from "../jobAttachments";
import type { DocumentVersion } from "./LibraryDocument";

/** What a version is called on screen: the user's label, else its file name, else its link's site. */
export function versionTitle(v: Pick<DocumentVersion, "label" | "fileName" | "url">): string {
  return v.label?.trim() || v.fileName || (v.url ? linkHost(v.url) : "") || "Untitled";
}
