// No "use client": pure, so it's unit tested.

import { fmtFullDay, toISO } from "../date";
import { typeWord } from "../jobAttachments";
import type { LibraryDocument } from "./LibraryDocument";
import { versionTitle } from "./versionTitle";

/** A library row's second line: the working copy (title, type, date) and how many versions there are. */
export function documentSummary(doc: Pick<LibraryDocument, "workingCopy" | "versions">): string {
  const n = doc.versions.length;
  const count = n === 0 ? "No versions" : `${n} ${n === 1 ? "version" : "versions"}`;
  const w = doc.workingCopy;
  if (!w) return n === 0 ? count : `No working copy · ${count}`;
  const type = w.format === "link" ? "Link" : typeWord(w.fileType);
  return [versionTitle(w), type, fmtFullDay(toISO(new Date(w.created))), count].join(" · ");
}
