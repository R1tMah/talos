import { cardDef, type CardRowDef } from "../homeCards";
import { tabShown } from "../tabShown";
import type { TabKey } from "../tabs";
import { PREP_TOOL_CARDS } from "./PREP_TOOL_CARDS";

/**
 * The rows a card's stats picker offers: all of them, but on Preparation only its sections whose
 * tool is on (Behavioral is the owner's), so no one is offered LeetCode rows they'd never see.
 * Unknown archive state offers every section the account can have.
 */
export function cardRowsOffered(card: string, archived: ReadonlySet<string> | null | undefined, owner: boolean | null): readonly CardRowDef[] {
  const rows = cardDef(card)?.rows ?? [];
  if (card !== "prep") return rows;
  const mocks = ["sysdesign", "aiassisted", "behavioral"] as const;
  return rows.filter((r) => {
    if (r.key === "mocks.week") return mocks.some((t) => tabShown(t, archived, owner));
    const tool = PREP_TOOL_CARDS.find((t) => r.key.startsWith(`${t.key}.`));
    return !tool || tabShown(tool.key as TabKey, archived, owner);
  });
}
