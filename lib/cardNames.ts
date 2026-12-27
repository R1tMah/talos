import { CARD_NAMES_KEY } from "./CARD_NAMES_KEY";
import type { CardConfig } from "./homeCards";

/**
 * What one card is called on Home when renamed: its title, its lines' labels by row key, and, for
 * a line that shows one pill per status or stage, each pill's label by row key, then by the status
 * or stage it counts. A `unit` saved before the unit stopped being renamable is dropped here, so it
 * can't linger on a card with no field left to clear it.
 */
export interface CardName {
  title?: string;
  rows?: Record<string, string>;
  values?: Record<string, Record<string, string>>;
}

/** Card key -> what it's renamed to. A card or line that isn't in it keeps its built-in text. */
export type CardNames = Record<string, CardName>;

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const labels = (v: unknown) => (isMap(v) ? Object.fromEntries(Object.entries(v).flatMap(([k, l]) => (text(l) ? [[k, text(l)!]] : []))) : {});

/**
 * The names saved beside the picks. They live in the same JSON object as the picks (whose values
 * are otherwise row-key lists), so they save, cancel and undo with them; anything malformed reads
 * as no name. Display only: never sent to a model or the connector.
 */
export function cardNames(config: CardConfig | null): CardNames {
  const raw = (config as Record<string, unknown> | null)?.[CARD_NAMES_KEY];
  if (!isMap(raw)) return {};
  const out: CardNames = {};
  for (const [card, v] of Object.entries(raw)) {
    if (!isMap(v)) continue;
    const name: CardName = {};
    if (text(v.title)) name.title = text(v.title);
    const rows = labels(v.rows);
    if (Object.keys(rows).length) name.rows = rows;
    const values = Object.fromEntries(Object.entries(isMap(v.values) ? v.values : {}).map(([k, m]) => [k, labels(m)] as const).filter(([, m]) => Object.keys(m).length));
    if (Object.keys(values).length) name.values = values;
    if (Object.keys(name).length) out[card] = name;
  }
  return out;
}
