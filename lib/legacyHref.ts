import { journalCategoryHref } from "./journalCategoryHref";
import { resumeHref, resumeSection } from "./resumeTab";

type Query = Record<string, string | string[] | undefined>;

const INTERVIEW_PAGES: Record<string, string> = {
  leetcode: "/tabs/leetcode",
  "system-design": "/tabs/sysdesign",
  "ai-assisted": "/tabs/aiassisted",
  behavioral: "/tabs/behavioral",
};

const JOURNAL_CATEGORIES: Record<string, string> = { personal: "personal", work: "journal", content: "content" };

const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/** The other query parameters, minus the ones that only picked a tab (Watch's ?add=1 prefill rides along). */
function rest(query: Query, drop: string[]) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (typeof v === "string" && !drop.includes(k)) q.set(k, v);
  return q.size ? `?${q}` : "";
}

/**
 * Where an address from before the split lands now. Recruiting, Interviews, Journals and Resume
 * were screens with a switch (?tab=…); each tab is a page of its own, and the Interviews hub is
 * gone (Home is where its cards went).
 */
export function legacyHref(screen: "recruiting" | "interviews" | "journals" | "resume", query: Query): string {
  const tab = str(query.tab);
  if (screen === "recruiting") {
    if (tab === "resume") return resumeHref(resumeSection(str(query.section)), str(query.template));
    if (tab === "interviews") return "/tabs";
    return `${tab === "callbacks" ? "/tabs/callbacks" : "/tabs/applications"}${rest(query, ["tab", "section", "template"])}`;
  }
  if (screen === "interviews") return (tab && INTERVIEW_PAGES[tab]) || "/tabs";
  if (screen === "resume") return resumeHref(resumeSection(str(query.section) ?? tab), str(query.template));
  if (!tab) return "/tabs/journals";
  return journalCategoryHref(JOURNAL_CATEGORIES[tab] ?? tab);
}
