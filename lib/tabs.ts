import type { Feature } from "./features/Feature";

// The tabs that can be archived, named once. Long Term is always on.
// The database accepts these keys (settings.archived_tabs check).
export const ARCHIVABLE = [
  { key: "weight", label: "Weight", href: "/tabs/weight" },
  { key: "nutrition", label: "Nutrition", href: "/tabs/nutrition" },
  { key: "lifts", label: "Lifts", href: "/tabs/lifts" },
  { key: "leetcode", label: "LeetCode", href: "/tabs/leetcode" },
  { key: "runs", label: "Runs", href: "/tabs/runs" },
  { key: "applications", label: "Applications", href: "/tabs/applications" },
  { key: "callbacks", label: "Callbacks", href: "/tabs/callbacks" },
  { key: "prep", label: "Preparation", href: "/tabs/prep" },
  { key: "contacts", label: "Contacts", href: "/tabs/contacts" },
  { key: "resume", label: "Resume", href: "/tabs/resume" },
  { key: "personal", label: "Journals", href: "/tabs/personal" }, // the switch behind Home's one Journals card
  { key: "talos", label: "Talos Improvements", href: "/settings/talos" }, // lives in Settings, not on Tabs
  { key: "sysdesign", label: "System Design Mocks", href: "/tabs/sysdesign" },
  { key: "aiassisted", label: "AI-Assisted Mocks", href: "/tabs/aiassisted" },
  { key: "chess", label: "Chess", href: "/tabs/chess" },
  { key: "learning", label: "Learning", href: "/tabs/learning" },
  { key: "behavioral", label: "Behavioral Mocks", href: "/tabs/behavioral" },
  { key: "experiences", label: "Recommendations", href: "/tabs/experiences" },
  { key: "github", label: "GitHub", href: "/tabs/github" },
] as const;

export type TabKey = (typeof ARCHIVABLE)[number]["key"];

export const tabLabel = (key: TabKey) => ARCHIVABLE.find((t) => t.key === key)!.label;

/**
 * Every tab chat can log to, in Chat's chip order. Subscriptions (in Finances) is the one
 * part of Finances chat can reach.
 */
export const CHAT_TABS = [
  { key: "weight", label: "Weight" },
  { key: "nutrition", label: "Nutrition" },
  // System Design and AI-Assisted Mocks stay out of chat: their entries are long summaries pasted into the tab.
  // Chess is read-only from chess.com (notes go through the connector). Learning: curriculums start from its form for now.
  // Lifts: chat can't log a set, only import a Liftoff or Hevy CSV, which needs no chip.
  // Preparation, Contacts and Resume have no chat tools. GitHub is read-only.
  ...ARCHIVABLE.filter((t) => t.key !== "weight" && t.key !== "nutrition" && t.key !== "lifts" && t.key !== "sysdesign" && t.key !== "aiassisted" && t.key !== "chess" && t.key !== "learning" && t.key !== "behavioral" && t.key !== "prep" && t.key !== "contacts" && t.key !== "resume" && t.key !== "github").map(({ key, label }) => ({ key, label: key === "personal" ? "Personal Journal" : label })),
  { key: "content", label: "Content" },
  { key: "journal", label: "Work Journal" },
  { key: "subscriptions", label: "Subscriptions" },
  { key: "spending", label: "Spending" },
] as const;

export type ChatTab = (typeof CHAT_TABS)[number]["key"];

export const isChatTab = (v: unknown): v is ChatTab => typeof v === "string" && CHAT_TABS.some((t) => t.key === v);

// Other words for each tab, for a typed answer to "Where does this go?".
const ALIASES: Record<ChatTab, string[]> = {
  weight: ["weigh in", "weigh-in"],
  nutrition: ["food", "meal", "meals", "calories", "protein"],
  leetcode: ["lc", "leet code"],
  runs: ["run", "running"],
  applications: ["application", "apps", "applied"],
  callbacks: ["callback", "interview", "oa"],
  content: ["content idea", "content ideas"],
  journal: ["work", "work journal", "journal"],
  personal: ["personal", "personal journal", "diary"],
  talos: ["talos", "talos improvement", "talos idea"],
  subscriptions: ["subscription", "subs"],
  spending: ["spend", "spent", "money", "purchase", "purchases", "finances"],
  experiences: ["recommendation", "recommendations", "experiences", "experience", "recs", "to try"],
};

/**
 * The tab a whole reply names ("weight", "it goes in food", "Work Journal."), or null.
 * Only the entire message counts, so "168 weight" is still an ordinary message.
 */
export function tabFromReply(text: string): ChatTab | null {
  const said = text
    .toLowerCase()
    .replace(/[.!?,"']/g, " ")
    .replace(/^\s*(?:(?:it\s+)?(?:goes|go|put it|log it|save it)\s+)?(?:(?:in|into|to|under)\s+)?(?:the\s+)?/, "")
    .replace(/\s+tab\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  for (const t of CHAT_TABS) {
    if (said === t.key || said === t.label.toLowerCase() || ALIASES[t.key].includes(said)) return t.key;
  }
  return null;
}

// Sites that start in Once in a while.
export const ONCE_IN_A_WHILE = [
  { key: "portfolio", label: "Portfolio", href: "/tabs/portfolio", sub: "Projects · Timeline · Experience", feature: "portfolio" },
] as const satisfies readonly { key: string; label: string; href: string; sub: string; feature: Feature }[];
