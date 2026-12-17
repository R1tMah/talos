// The Resume screens, named once: four trackers of their own (Base, Bullet Bank, Templates,
// Files & prompt) at /tabs/resume, /tabs/resume/bank, … Always on: not in lib/tabs.ts's
// ARCHIVABLE list, so they can't be archived. No "use client".

export const RESUME_SECTIONS = [
  { tab: "base", label: "Base", title: "Resume Base", card: "resume-base", href: "/tabs/resume" },
  { tab: "bank", label: "Bank", title: "Bullet Bank", card: "resume-bank", href: "/tabs/resume/bank" },
  { tab: "templates", label: "Templates", title: "Templates", card: "resume-templates", href: "/tabs/resume/templates" },
  { tab: "files", label: "Files & prompt", title: "Files & prompt", card: "resume-files", href: "/tabs/resume/files" },
] as const;

export type ResumeSection = (typeof RESUME_SECTIONS)[number]["tab"];

/** The section named in a URL (?tab= or ?section=), or Base. */
export function resumeSection(v: unknown): ResumeSection {
  return RESUME_SECTIONS.find((s) => s.tab === v)?.tab ?? "base";
}

/** Where a Resume section lives, with the template in the URL when one is named (only Base has one). */
export function resumeHref(section: ResumeSection = "base", templateId?: string | null): string {
  const path = RESUME_SECTIONS.find((s) => s.tab === section)!.href;
  return templateId && section === "base" ? `${path}?${new URLSearchParams({ template: templateId })}` : path;
}
