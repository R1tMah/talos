import type { DashboardDraft } from "./dashboardDraft";
import { addTabToDraftGroup } from "./addTabToDraftGroup";
import { editDraftGroup } from "./editDraftGroup";
import { moveDraftCard } from "./moveDraftCard";
import type { RestoreTarget } from "./RestoreTarget";
import { setDraftArchived } from "./setDraftArchived";
import { tabCards } from "./tabCards";

/**
 * A hidden tracker brought back. "stay" leaves it where it was (in its group, if any); a section
 * takes its cards out of any group to stand on their own there; a group takes them in, out of
 * whichever group held them. `also` comes back with it, moving nothing: the tools hidden with
 * Preparation, which have no cards of their own.
 */
export function restoreDraftTab(draft: DashboardDraft, tab: string, to: RestoreTarget, customJournalIds: readonly string[] = [], also: readonly string[] = []): DashboardDraft {
  const restored = setDraftArchived(draft, tab, false, customJournalIds);
  const shown = also.length ? { ...restored, archived: restored.archived.filter((t) => !also.includes(t)) } : restored;
  if (to === "stay") return shown;
  if (typeof to === "object") return addTabToDraftGroup(shown, tab, to.group, customJournalIds);
  const cards = tabCards(tab);
  let next = shown;
  for (const g of shown.groups) {
    if (!g.memberIds.some((m) => cards.includes(m))) continue;
    const memberIds = g.memberIds.filter((m) => !cards.includes(m));
    next = editDraftGroup(next, g.id, { name: g.name, icon: g.icon, memberIds, rows: g.rows }, customJournalIds);
  }
  return cards.reduce((d, card) => moveDraftCard(d, card, to, customJournalIds), next);
}
