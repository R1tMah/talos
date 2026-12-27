import { CARD_NAMES_KEY } from "./CARD_NAMES_KEY";
import type { CardConfig } from "./homeCards";

/** What one card is called on Home when renamed: its title, and its lines' labels by row key. */
export interface CardName {
  title?: string;
  rows?: Record<string, string>;
}

/** Card key -> what it's renamed to. A card or line that isn't in it keeps its built-in text. */
export type CardNames = Record<string, CardName>;

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/**
 * The names saved beside the picks. They live in the same JSON object as the picks (whose values
 * are otherwise row-key lists), so they save, cancel and undo with them; anything malformed reads
 * as no name. Display only: never sent to a model or the connector.
 */
export function cardNames(config: CardConfig | null): CardNames {
  const raw = (config as Record<string, unknown> | null)?.[CARD_NAMES_KEY];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: CardNames = {};
  for (const [card, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const { title, rows } = v as { title?: unknown; rows?: unknown };
    const name: CardName = {};
    if (text(title)) name.title = text(title);
    if (rows && typeof rows === "object" && !Array.isArray(rows)) {
      const labels = Object.fromEntries(Object.entries(rows).flatMap(([k, l]) => (text(l) ? [[k, text(l)!]] : [])));
      if (Object.keys(labels).length) name.rows = labels;
    }
    if (name.title || name.rows) out[card] = name;
  }
  return out;
}
