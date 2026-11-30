// The Resume tab's sections (app/tabs/resume), named once. Always on: it isn't in lib/tabs.ts's
// ARCHIVABLE list, so it can't be archived. No "use client": the page reads ?tab= on the server.

export const RESUME_SECTIONS = [
  { tab: "base", label: "Base" },
  { tab: "bank", label: "Bank" },
  { tab: "templates", label: "Templates" },
  { tab: "files", label: "Files & prompt" },
] as const;

export type ResumeSection = (typeof RESUME_SECTIONS)[number]["tab"];

/** The section named in the URL, or Base. */
export function resumeSection(v: unknown): ResumeSection {
  return RESUME_SECTIONS.find((s) => s.tab === v)?.tab ?? "base";
}
