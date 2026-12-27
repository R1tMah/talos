import { cardNames } from "./cardNames";
import type { CardConfig } from "./homeCards";
import { storeCardNames } from "./storeCardNames";

/** The picks with one card's title and line names back to the built-in text. */
export function withoutCardNames(config: CardConfig, card: string): CardConfig {
  const { [card]: _, ...others } = cardNames(config);
  return storeCardNames(config, others);
}
