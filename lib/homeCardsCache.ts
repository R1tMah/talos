import type { CardConfig } from "./homeCards";
import { lastKnown } from "./lastKnown";

/**
 * Home's remembered card picks and names (lib/lastKnown.ts). A screen that saves them away from
 * Home sets it, so Home draws the new names the moment it opens instead of the old ones.
 */
export function homeCardsCache() {
  return lastKnown<CardConfig>("talos.cache.homeCards", { version: 1 });
}
