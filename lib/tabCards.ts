import { GROUPABLE_CARDS, type TrackerCard } from "./groupableCards";

/** The Home cards an archive switch hides and restores (Nutrition has three). */
export function tabCards(tab: string): string[] {
  return (GROUPABLE_CARDS as readonly TrackerCard[]).filter((c) => c.tab === tab).map((c) => c.id);
}
