import type { CardConfig } from "../homeCards";
import { PREP_PICKS_MERGED } from "./PREP_PICKS_MERGED";

/** The sections' rows Preparation shows by default (lib/prep/prepToolRows.ts). */
const TOOL_DEFAULTS = ["leetcode.week", "leetcode.redo", "mocks.week"];

/**
 * Preparation's picks saved before LeetCode and the mocks became its sections: kept, with the
 * sections' default rows after them, so LeetCode's numbers still show. The old LeetCode and mock
 * cards' own picks don't carry over: without picks of its own, Preparation shows its four default
 * rows, however many old cards fold into it. Once Preparation's picks are saved again
 * (withCardPicks marks them), they're used as they are.
 */
export function inheritPrepPicks(config: CardConfig | null): CardConfig | null {
  if (!config || config[PREP_PICKS_MERGED] || !config.prep) return config;
  return { ...config, prep: [...config.prep, ...TOOL_DEFAULTS.filter((k) => !config.prep!.includes(k))] };
}
