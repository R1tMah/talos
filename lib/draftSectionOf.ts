import { sectionsWith } from "./sectionsWith";
import type { DashboardDraft } from "./dashboardDraft";

/** Which section a card or group card is in under this draft, with that section's ids; null for a card inside a group. */
export function draftSectionOf(draft: DashboardDraft, card: string, customJournalIds: readonly string[]): { section: "main" | "once"; ids: string[] } | null {
  const { main, once } = sectionsWith(draft.order, draft.groups, customJournalIds);
  if (main.includes(card)) return { section: "main", ids: main };
  if (once.includes(card)) return { section: "once", ids: once };
  return null;
}
