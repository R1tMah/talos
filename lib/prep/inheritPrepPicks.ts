import type { CardConfig } from "../homeCards";
import { PREP_PICKS_MERGED } from "./PREP_PICKS_MERGED";
import { PREP_TOOL_CARDS } from "./PREP_TOOL_CARDS";

/**
 * Picks saved before LeetCode and the mocks became sections of Preparation, read into
 * Preparation's: its own picks (or defaults), then for each tool its old big number and the rows
 * its card showed (picked, or its defaults). Once Preparation's picks are saved again
 * (withCardPicks marks them), they're used as they are. Nothing customized: left alone, and
 * Preparation's defaults already match the old cards'.
 */
export function inheritPrepPicks(config: CardConfig | null): CardConfig | null {
  if (!config || config[PREP_PICKS_MERGED]) return config;
  if (!config.prep && !PREP_TOOL_CARDS.some((t) => config[t.key])) return config;
  const own = config.prep ?? ["minutesWeek", "month"];
  const tools = PREP_TOOL_CARDS.flatMap((t) => {
    const picked: readonly string[] = config[t.key] ?? t.rows.filter((r) => r.on).map((r) => r.key);
    const head = t.rows.filter((r) => "headline" in r && r.headline).map((r) => r.key);
    return [...new Set([...head, ...picked])].map((k) => `${t.key}.${k}`);
  });
  return { ...config, prep: [...own, ...tools] };
}
