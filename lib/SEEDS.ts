/**
 * The groups an account starts with: the old multi-tab screens, as ordinary custom groups. Journals
 * also takes every custom journal's card (`customJournals`).
 */
export const SEEDS: readonly { name: string; icon: string; members: readonly string[]; customJournals?: true }[] = [
  { name: "Weight", icon: "scale", members: ["weight", "lifts"] },
  {
    name: "Recruiting", icon: "briefcase", members: [
      "applications", "callbacks", "prep", "leetcode", "sysdesign", "aiassisted", "behavioral",
      "contacts", "documents", "resume-base", "resume-bank", "resume-templates", "resume-files",
    ],
  },
  { name: "Journals", icon: "book", members: ["personal", "journal", "content"], customJournals: true },
  { name: "Nutrition", icon: "utensils", members: ["nutrition", "meals", "foods"] },
  { name: "Recommendations", icon: "star", members: ["experiences", "experiences-done"] },
  { name: "Future Letters", icon: "mail", members: ["letters", "letters-opened"] },
  { name: "Portfolio", icon: "globe", members: ["portfolio", "portfolio-timeline", "portfolio-experience"] },
];
