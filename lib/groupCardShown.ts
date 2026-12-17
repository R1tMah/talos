import { GROUPS } from "./tabGroups";
import { tabShown } from "./tabShown";
import type { TabKey } from "./tabs";

// The tabs behind each card: the card shows while any of them isn't archived. Cards with no
// archivable tab (Letters, Journals) always show; Reminders is the owner's.
const TABS: Record<string, readonly TabKey[]> = {
  weight: ["weight"], nutrition: ["nutrition"], runs: ["runs"], chess: ["chess"], learning: ["learning"],
  experiences: ["experiences"], recruiting: ["applications", "callbacks"],
  interviews: GROUPS.interviews.map((t) => t.key),
};

/** Whether a card shows on Home (and so in its group): an archived tracker drops out until restored. */
export function groupCardShown(card: string, archived: ReadonlySet<string> | null, owner: boolean | null): boolean {
  if (card === "reminders") return owner === true;
  const tabs = TABS[card];
  return !tabs || tabs.some((t) => tabShown(t, archived, owner));
}
