import { CARD_NAME_LIMITS } from "./CARD_NAME_LIMITS";
import { cardNames } from "./cardNames";
import { cardDef, type CardConfig } from "./homeCards";
import { storeCardNames } from "./storeCardNames";

/**
 * The picks with one card's title (`row` null) or one of its lines renamed. The name is trimmed
 * and cut to fit; an empty one puts the built-in text back. A card or line Home doesn't know, or
 * a line named by what it counts (each status), is left as it is.
 */
export function withCardName(config: CardConfig, card: string, row: string | null, name: string): CardConfig {
  const def = cardDef(card);
  if (!def) return config;
  if (row !== null && !def.rows.some((r) => r.key === row && !r.namedByValue)) return config;
  const text = name.trim().slice(0, row === null ? CARD_NAME_LIMITS.title : CARD_NAME_LIMITS.row).trim();
  const names = cardNames(config);
  const { title, rows = {} } = names[card] ?? {};
  const next = row === null
    ? { title: text || undefined, rows }
    : { title, rows: Object.fromEntries(Object.entries({ ...rows, [row]: text }).filter(([, l]) => l)) };
  const { [card]: _, ...others } = names;
  const kept = {
    ...(next.title ? { title: next.title } : {}),
    ...(Object.keys(next.rows).length ? { rows: next.rows } : {}),
  };
  return storeCardNames(config, Object.keys(kept).length ? { ...others, [card]: kept } : others);
}
