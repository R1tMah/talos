// No "use client": pure, so it's unit tested.

import { fmtFullDay, toISO } from "./date";
import type { DocumentLoad } from "./documents/DocumentLoad";
import type { LibraryDocument } from "./documents/LibraryDocument";
import type { ResumeSection } from "./resumeTab";
import type { ResumeSummary } from "./ResumeSummary";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const day = (iso: string) => fmtFullDay(toISO(new Date(iso)));
const edited = (iso: string | null) => (iso ? [`edited ${day(iso)}`] : []);
const FAILED = "Couldn’t load";

/**
 * The one line under each row of the Resume page, so it reads at a glance without opening
 * anything. Null while that part is still loading. Documents counts what isn't archived and
 * dates the newest change, a new version included.
 */
export function resumeSummaryLines(summary: ResumeSummary | null, documents: DocumentLoad<LibraryDocument[]> | null): Record<"documents" | ResumeSection, string | null> {
  const t = summary?.templates;
  const k = summary?.bank;
  const p = summary?.prompt;
  return {
    documents: !documents ? null : documents.status === "ready" ? documentsLine(documents.data) : documents.status === "failed" ? FAILED : "Not available yet",
    base: !summary ? null : !t ? FAILED : t.count === 0 ? "Add a template first" : count(t.count, "base resume", "base resumes"),
    bank: !summary ? null : !k ? FAILED : k.entries === 0 ? "Empty" : [count(k.entries, "entry", "entries"), count(k.bullets, "bullet", "bullets"), ...edited(k.updated)].join(" · "),
    templates: !summary ? null : !t ? FAILED : t.count === 0 ? "None yet" : [count(t.count, "template", "templates"), ...edited(t.updated)].join(" · "),
    files: !summary ? null : !p ? FAILED : `${p.custom ? "Your" : "Starter"} prompt wording · base text · resume PDFs`,
  };
}

function documentsLine(docs: LibraryDocument[]): string {
  const live = docs.filter((d) => !d.archived);
  if (docs.length === 0) return "None yet: upload a resume or cover letter";
  const newest = docs.flatMap((d) => [d.updated, ...d.versions.map((v) => v.created)]).reduce((a, b) => (b > a ? b : a));
  return [count(live.length, "document", "documents"), `updated ${day(newest)}`].join(" · ");
}
