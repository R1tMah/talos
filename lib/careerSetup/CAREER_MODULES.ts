import type { GroupIconName } from "@/lib/groupIconNames";

/**
 * The Career setup's modules, in the order shown. Each is a tracker switch (settings.archived_tabs),
 * turned on or off by the answer, except Applications (`always`), which is on whenever Career is.
 * `swe` modules are the software-engineering trackers (lib/SPECIALIST_TABS.ts), offered only
 * under software engineering.
 */
export const CAREER_MODULES: readonly {
  key: string;
  label: string;
  icon: GroupIconName;
  description: string;
  always?: true;
  swe?: true;
}[] = [
  { key: "applications", label: "Applications", icon: "briefcase", always: true, description: "Jobs you've applied to or want to, and where each one stands." },
  { key: "callbacks", label: "Callbacks and interviews", icon: "briefcase", description: "Calls, assessments and interviews after you apply." },
  { key: "resume", label: "Documents and resume", icon: "list", description: "Your resumes and the files you send with applications." },
  { key: "prep", label: "Preparation", icon: "calendar", description: "What you do to get ready, and for how long." },
  { key: "contacts", label: "Contacts", icon: "list", description: "Recruiters, referrals and people you meet, with follow-ups." },
  { key: "leetcode", label: "LeetCode", icon: "code", swe: true, description: "Coding problems you've solved, by difficulty and topic." },
  { key: "sysdesign", label: "System Design Mocks", icon: "nodes", swe: true, description: "Practice system design interviews and how they went." },
  { key: "aiassisted", label: "AI-Assisted Mocks", icon: "sparkles", swe: true, description: "Practice interviews where you build with an AI assistant." },
  { key: "behavioral", label: "Behavioral Mocks", icon: "star", swe: true, description: "Practice answers to behavioral questions." },
];
