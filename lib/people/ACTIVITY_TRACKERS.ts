/**
 * The trackers public.owner_user_activity counts, in the order the app shows them (lib/about.ts).
 * `ownerOnly` ones are left out of a person's "Nothing yet in" line, since no one else has them.
 */
export const ACTIVITY_TRACKERS: { key: string; label: string; ownerOnly?: boolean }[] = [
  { key: "weight", label: "Weight" },
  { key: "lifts", label: "Lifts" },
  { key: "nutrition", label: "Nutrition" },
  { key: "runs", label: "Runs" },
  { key: "applications", label: "Applications" },
  { key: "callbacks", label: "Callbacks" },
  { key: "prep", label: "Preparation" },
  { key: "contacts", label: "Contacts" },
  { key: "leetcode", label: "LeetCode" },
  { key: "sysdesign", label: "System Design Mocks" },
  { key: "aiassisted", label: "AI-Assisted Mocks" },
  { key: "behavioral", label: "Behavioral Mocks", ownerOnly: true },
  { key: "resume", label: "Resume documents" },
  { key: "journals", label: "Journals" },
  { key: "experiences", label: "Recommendations" },
  { key: "learning", label: "Learning", ownerOnly: true },
  { key: "seasons", label: "Seasons" },
  { key: "season_updates", label: "Season updates" },
  { key: "reminders", label: "Long-Term Reminders", ownerOnly: true },
  { key: "letters", label: "Future Letters" },
  { key: "spending", label: "Spending", ownerOnly: true },
  { key: "subscriptions", label: "Subscriptions", ownerOnly: true },
  { key: "talos", label: "Talos Improvements", ownerOnly: true },
];
