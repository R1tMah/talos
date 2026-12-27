import type { CardNameChange } from "./CardNameChange";
import type { CardConfig } from "./homeCards";
import { withCardName } from "./withCardName";

/** The picks with each of these parts renamed, in order (lib/withCardName.ts). */
export function withCardNames(config: CardConfig, changes: readonly CardNameChange[]): CardConfig {
  return changes.reduce((c, { card, part, name }) => withCardName(c, card, part, name), config);
}
