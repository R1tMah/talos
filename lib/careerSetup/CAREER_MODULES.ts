import type { GroupIconName } from "@/lib/groupIconNames";

/**
 * The Career setup's modules, in the order shown. `kind` says what picking one does:
 * - "always": Applications, on whenever Career is.
 * - "tracker": a tracker switch (settings.archived_tabs), turned on or off by the answer.
 * - "follows": a card with no switch of its own, shown while Applications is (lib/groupableCards.ts).
 *   In onboarding the answer only places its card on the first dashboard: on the Dashboard when
 *   picked, in Once in a while when not. Settings lists it as coming with Applications.
 * `swe` modules are the software-engineering trackers (lib/SPECIALIST_TABS.ts), offered only
 * under software engineering.
 */
export const CAREER_MODULES: readonly {
  key: string;
  label: string;
  icon: GroupIconName;
  description: string;
  kind: "always" | "tracker" | "follows";
  swe?: true;
}[] = [
  { key: "applications", label: "Applications", icon: "briefcase", kind: "always", description: "Jobs you've applied to or want to, and where each one stands." },
  { key: "callbacks", label: "Callbacks and interviews", icon: "briefcase", kind: "tracker", description: "Calls, assessments and interviews after you apply." },
  { key: "resume", label: "Documents and resume", icon: "list", kind: "follows", description: "Your resumes and the files you send with applications." },
  { key: "prep", label: "Preparation", icon: "calendar", kind: "follows", description: "What you do to get ready, and for how long." },
  { key: "contacts", label: "Contacts", icon: "list", kind: "follows", description: "Recruiters, referrals and people you meet, with follow-ups." },
  { key: "leetcode", label: "LeetCode", icon: "code", kind: "tracker", swe: true, description: "Coding problems you've solved, by difficulty and topic." },
  { key: "sysdesign", label: "System Design Mocks", icon: "nodes", kind: "tracker", swe: true, description: "Practice system design interviews and how they went." },
  { key: "aiassisted", label: "AI-Assisted Mocks", icon: "sparkles", kind: "tracker", swe: true, description: "Practice interviews where you build with an AI assistant." },
  { key: "behavioral", label: "Behavioral Mocks", icon: "star", kind: "tracker", swe: true, description: "Practice answers to behavioral questions." },
];
