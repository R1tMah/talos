import { customJournalCard } from "./customJournalCard";

/**
 * The cards that were one before the split, and the cards they became, in the order their tabs
 * had. Weight, Nutrition, Recommendations, Future Letters and Portfolio keep their old id for
 * their first screen. Resume was a tab of Recruiting, so it follows it. Journals also becomes one card per custom journal (`customJournalIds`).
 */
const SPLIT: Record<string, readonly string[]> = {
  weight: ["weight", "lifts"],
  recruiting: ["applications", "callbacks", "prep", "contacts", "documents", "resume-base", "resume-bank", "resume-templates", "resume-files"],
  interviews: ["leetcode", "sysdesign", "aiassisted", "behavioral"],
  journals: ["personal", "journal", "content"],
  nutrition: ["nutrition", "meals", "foods"],
  experiences: ["experiences", "experiences-done"],
  letters: ["letters", "letters-opened"],
  portfolio: ["portfolio", "portfolio-timeline", "portfolio-experience"],
};

/** The new ids behind one id from a saved order or group: itself when it was never split. */
export function expandLegacyId(id: string, customJournalIds: readonly string[] = []): string[] {
  const split = SPLIT[id];
  if (!split) return [id];
  return id === "journals" ? [...split, ...customJournalIds.map(customJournalCard)] : [...split];
}

/** `ids` with every old card replaced by its new ones, each id once, at its first place. */
export function expandLegacyIds(ids: readonly string[], customJournalIds: readonly string[] = []): string[] {
  return [...new Set(ids.flatMap((id) => expandLegacyId(id, customJournalIds)))];
}

/**
 * A saved dashboard order with the old cards replaced by the new ones in the same place. A
 * Once-in-a-while marker follows each new card. Nothing is dropped: every id that isn't an old
 * card (groups, markers for other cards) stays as it is.
 */
export function expandLegacyOrder(order: readonly string[], customJournalIds: readonly string[] = []): string[] {
  return [...new Set(order.flatMap((id) => {
    const swap = id.startsWith("@swap/") ? id.slice(6) : null;
    return swap !== null ? expandLegacyId(swap, customJournalIds).map((n) => `@swap/${n}`) : expandLegacyId(id, customJournalIds);
  }))];
}
