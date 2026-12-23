// No "use client": pure, so it's unit tested.

import { fmtDay, toISO } from "../date";
import { linkHost, typeWord } from "../jobAttachments";
import { DOCUMENT_KINDS } from "./DOCUMENT_KINDS";
import type { OpportunityDocument } from "./LibraryDocument";

const day = (iso: string) => fmtDay(toISO(new Date(iso)));

/** What a job's document row says, all from the link's snapshot: never the library's current name or label. */
export function linkedDocumentText(link: OpportunityDocument): { kind: string; name: string; detail: string; marker: string } {
  const version = link.versionLabel ?? (link.format === "link" ? (link.url ? linkHost(link.url) : null) : link.fileName);
  return {
    kind: DOCUMENT_KINDS.find((k) => k.key === link.documentKind)?.label ?? "Document",
    name: link.documentName,
    detail: [version, link.format === "link" ? "Link" : typeWord(link.fileType), `linked ${day(link.linked)}`].filter(Boolean).join(" · "),
    marker: link.use === "submitted" ? (link.submittedAt ? `Submitted ${day(link.submittedAt)}` : "Submitted") : "Intended",
  };
}
