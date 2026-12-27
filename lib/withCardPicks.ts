import { cleanPick, type CardConfig } from "./homeCards";
import { PREP_PICKS_MERGED } from "./prep/PREP_PICKS_MERGED";
import { PREP_TOOL_CARDS } from "./prep/PREP_TOOL_CARDS";

/**
 * The picks with one card's rows set (`null`: back to its defaults). Preparation's picks now hold
 * its sections' rows too, so saving them drops the old LeetCode and mock picks and marks the
 * merge done (lib/prep/inheritPrepPicks.ts).
 */
export function withCardPicks(config: CardConfig, card: string, keys: string[] | null): CardConfig {
  const { [card]: _, ...rest } = config;
  const next: CardConfig = keys ? { ...rest, [card]: cleanPick(card, keys) } : rest;
  if (card !== "prep") return next;
  for (const t of PREP_TOOL_CARDS) delete next[t.key];
  return { ...next, [PREP_PICKS_MERGED]: [] };
}
