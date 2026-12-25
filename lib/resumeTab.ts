// The Resume page (/tabs/resume) and its tools, named once. The page holds Documents and these
// four compartments; each tool opens as a page of its own under it. Always on: not in
// lib/tabs.ts's ARCHIVABLE list, so it can't be archived. No "use client".

export const RESUME_SECTIONS = [
  { tab: "base", title: "Base resume", href: "/tabs/resume/base" },
  { tab: "bank", title: "Bullet bank", href: "/tabs/resume/bank" },
  { tab: "templates", title: "Templates", href: "/tabs/resume/templates" },
  { tab: "files", title: "Files & prompt", href: "/tabs/resume/files" },
] as const;

export type ResumeSection = (typeof RESUME_SECTIONS)[number]["tab"];

export const RESUME_HOME = "/tabs/resume";

/** The Resume page with Documents open: where the old Documents screen and a document's back button land. */
export const RESUME_DOCUMENTS = "/tabs/resume?open=documents";

/** One library document's page. */
export const documentHref = (id: string) => `/tabs/resume/documents/${encodeURIComponent(id)}`;

/** Where a Resume tool lives, with the template in the URL when one is named (only Base has one). */
export function resumeHref(section: ResumeSection = "base", templateId?: string | null): string {
  const path = RESUME_SECTIONS.find((s) => s.tab === section)!.href;
  return templateId && section === "base" ? `${path}?${new URLSearchParams({ template: templateId })}` : path;
}
