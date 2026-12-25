import type { Feature } from "./features/Feature";
import type { GroupIconName } from "./groupIconNames";
import type { TabKey } from "./tabs";

/**
 * Every tracker card on Home, one per screen: the dashboard order, custom groups and Home's
 * StatCards all name cards by `id`. `tab` is the archive switch behind it (several cards can share
 * one, e.g. all three Nutrition cards), `feature` the owner-only switch it needs, and `ownerOnly`
 * a card only the owner has. `follows` is the tracker a card without one of its own shows with:
 * Preparation, Documents, Contacts and the Resume cards are for applying, so they're on Home only while Applications is. Custom journals are cards too, but there is one per journal, so they
 * aren't listed here (lib/customJournalCard.ts). Seasons and Finances aren't cards that group.
 */
export interface TrackerCard {
  id: string;
  icon: GroupIconName;
  title: string;
  tab?: TabKey;
  feature?: Feature;
  ownerOnly?: boolean;
  follows?: TabKey;
  /** Starts in Once in a while; everything else starts on the Dashboard. */
  once?: boolean;
  href: string;
}

export const GROUPABLE_CARDS = [
  { id: "weight", icon: "scale", title: "Weight", tab: "weight", href: "/tabs/weight" },
  { id: "lifts", icon: "dumbbell", title: "Lifts", tab: "lifts", href: "/tabs/lifts" },
  { id: "nutrition", icon: "utensils", title: "Food log", tab: "nutrition", href: "/tabs/nutrition" },
  { id: "meals", icon: "list", title: "Saved meals", tab: "nutrition", href: "/tabs/nutrition/meals" },
  { id: "foods", icon: "utensils", title: "Foods", tab: "nutrition", href: "/tabs/nutrition/foods" },
  { id: "runs", icon: "run", title: "Runs", tab: "runs", href: "/tabs/runs" },
  { id: "applications", icon: "briefcase", title: "Applications", tab: "applications", href: "/tabs/applications" },
  { id: "callbacks", icon: "briefcase", title: "Callbacks", tab: "callbacks", href: "/tabs/callbacks" },
  { id: "prep", icon: "calendar", title: "Preparation", follows: "applications", href: "/tabs/prep" },
  { id: "leetcode", icon: "code", title: "LeetCode", tab: "leetcode", href: "/tabs/leetcode" },
  { id: "sysdesign", icon: "nodes", title: "System Design", tab: "sysdesign", href: "/tabs/sysdesign" },
  { id: "aiassisted", icon: "sparkles", title: "AI-Assisted", tab: "aiassisted", href: "/tabs/aiassisted" },
  { id: "behavioral", icon: "star", title: "Behavioral", tab: "behavioral", ownerOnly: true, href: "/tabs/behavioral" },
  { id: "contacts", icon: "list", title: "Contacts", follows: "applications", href: "/tabs/contacts" },
  { id: "documents", icon: "list", title: "Documents", follows: "applications", href: "/tabs/documents" },
  { id: "resume-base", icon: "list", title: "Resume Base", follows: "applications", href: "/tabs/resume" },
  { id: "resume-bank", icon: "list", title: "Bullet Bank", follows: "applications", href: "/tabs/resume/bank" },
  { id: "resume-templates", icon: "list", title: "Templates", follows: "applications", href: "/tabs/resume/templates" },
  { id: "resume-files", icon: "list", title: "Files & prompt", follows: "applications", href: "/tabs/resume/files" },
  { id: "journal-all", icon: "book", title: "Journals", href: "/tabs/journals" },
  { id: "personal", icon: "book", title: "Personal", tab: "personal", href: "/tabs/personal" },
  { id: "journal", icon: "book", title: "Work", ownerOnly: true, href: "/tabs/journal" },
  { id: "content", icon: "book", title: "Content", ownerOnly: true, href: "/tabs/content" },
  { id: "experiences", icon: "star", title: "Recommendations", tab: "experiences", href: "/tabs/experiences" },
  { id: "experiences-done", icon: "star", title: "Experiences", tab: "experiences", href: "/tabs/experiences/done" },
  { id: "chess", icon: "chess", title: "Chess", tab: "chess", href: "/tabs/chess" },
  { id: "learning", icon: "cap", title: "Learning", tab: "learning", once: true, href: "/tabs/learning" },
  { id: "reminders", icon: "bell", title: "Long-Term Reminders", ownerOnly: true, once: true, href: "/tabs/reminders" },
  { id: "letters", icon: "mail", title: "Sealed letters", once: true, href: "/tabs/letters" },
  { id: "letters-opened", icon: "mail", title: "Opened letters", once: true, href: "/tabs/letters/opened" },
  { id: "portfolio", icon: "globe", title: "Projects", feature: "portfolio", once: true, href: "/tabs/portfolio" },
  { id: "portfolio-timeline", icon: "globe", title: "Timeline", feature: "portfolio", once: true, href: "/tabs/portfolio/timeline" },
  { id: "portfolio-experience", icon: "globe", title: "Portfolio experience", feature: "portfolio", once: true, href: "/tabs/portfolio/experience" },
] as const satisfies readonly TrackerCard[];

export const groupableCard = (id: string): TrackerCard | undefined => (GROUPABLE_CARDS as readonly TrackerCard[]).find((c) => c.id === id);
