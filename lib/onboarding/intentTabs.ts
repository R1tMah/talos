import { INTENT_OPTIONS } from "./INTENT_OPTIONS";

/** The tabs the answers turn on, without repeats, in the answers' order on the screen. */
export function intentTabs(intents: readonly string[]): string[] {
  return [...new Set(INTENT_OPTIONS.filter((o) => intents.includes(o.key)).flatMap((o) => o.tabs))];
}
