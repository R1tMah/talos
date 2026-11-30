// The Resume tab's sections, named once. Resume is a tab of Recruiting
// (/tabs/recruiting?tab=resume&section=…), next to Interviews. Always on: it isn't in
// lib/tabs.ts's ARCHIVABLE list, so it can't be archived. No "use client".

export const RESUME_SECTIONS = [
  { tab: "base", label: "Base" },
  { tab: "bank", label: "Bank" },
  { tab: "templates", label: "Templates" },
  { tab: "files", label: "Files & prompt" },
] as const;

export type ResumeSection = (typeof RESUME_SECTIONS)[number]["tab"];

/** Recruiting's switch value for Resume (its ?tab=). */
export const RESUME_TAB = "resume";

/** The section named in the URL, or Base. */
export function resumeSection(v: unknown): ResumeSection {
  return RESUME_SECTIONS.find((s) => s.tab === v)?.tab ?? "base";
}

/** Where a Resume section lives: Recruiting's Resume tab, with the section (and Base's template) in the URL. */
export function resumeHref(section?: ResumeSection, templateId?: string | null): string {
  const q = new URLSearchParams({ tab: RESUME_TAB });
  if (section) q.set("section", section);
  if (templateId) q.set("template", templateId);
  return `/tabs/recruiting?${q}`;
}
