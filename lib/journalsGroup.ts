import { customJournalOf } from "./customJournalCard";
import type { TrackerGroup } from "./trackerGroup";

const BUILT_IN = ["journal-all", "personal", "journal", "content"];

/** The group a new custom journal joins: the first one that holds a journal (Personal, Work, Content or another custom journal). */
export function journalsGroup(groups: readonly TrackerGroup[] | null): TrackerGroup | undefined {
  return groups?.find((g) => g.memberIds.some((m) => BUILT_IN.includes(m) || customJournalOf(m) !== null));
}
