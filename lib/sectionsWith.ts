import { cardHome } from "./cardHome";
import { dashboardSections } from "./dashboardSections";
import { customJournalCard } from "./customJournalCard";
import { GROUPABLE_CARDS } from "./groupableCards";
import { groupCardId } from "./groupCardId";
import type { TrackerGroup } from "./trackerGroup";

/**
 * Both sections as they stand with these groups: a card inside a group isn't a card of its own.
 * `customJournalIds` are the cards of the user's custom journals, which belong to the Dashboard.
 */
export function sectionsWith(order: string[], groups: TrackerGroup[], customJournalIds: readonly string[] = []) {
  const inGroup = new Set(groups.flatMap((g) => g.memberIds));
  const free = [...GROUPABLE_CARDS.map((c) => c.id as string), ...customJournalIds.map(customJournalCard)].filter((id) => !inGroup.has(id));
  return dashboardSections(
    [...groups.map((g) => groupCardId(g.id)), ...free.filter((id) => cardHome(id) === "main")],
    free.filter((id) => cardHome(id) === "once"),
    order,
  );
}
