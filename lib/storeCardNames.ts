import { CARD_NAMES_KEY } from "./CARD_NAMES_KEY";
import type { CardNames } from "./cardNames";
import type { CardConfig } from "./homeCards";

/** The picks with these names in them; no names leaves no key behind. */
export function storeCardNames(config: CardConfig, names: CardNames): CardConfig {
  const { [CARD_NAMES_KEY]: _, ...rest } = config;
  return Object.keys(names).length ? ({ ...rest, [CARD_NAMES_KEY]: names } as unknown as CardConfig) : rest;
}
