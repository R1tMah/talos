// No "use client": pure, so it's unit tested.

import type { JobAttachment } from "../jobAttachmentsData";

/** "2 files, 1 link" */
export function attachmentsSummary(items: readonly Pick<JobAttachment, "kind">[]) {
  const n = (kind: JobAttachment["kind"]) => items.filter((a) => a.kind === kind).length;
  const part = (count: number, word: string) => count > 0 && `${count} ${word}${count === 1 ? "" : "s"}`;
  return [part(n("file"), "file"), part(n("link"), "link"), part(n("note"), "note")].filter(Boolean).join(", ") || "None";
}
