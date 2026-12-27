import { CARD_NAME_LIMITS } from "./CARD_NAME_LIMITS";
import type { CardPart } from "./CardPart";
import { cardNames, type CardName } from "./cardNames";
import type { CardConfig } from "./homeCards";
import { nameableParts } from "./nameableParts";
import { storeCardNames } from "./storeCardNames";

const setOrDrop = <T,>(map: Record<string, T>, key: string, value: T | "") =>
  Object.fromEntries(Object.entries({ ...map, [key]: value }).filter(([, v]) => v !== "" && (typeof v !== "object" || Object.keys(v as object).length))) as Record<string, T>;

/**
 * The picks with one part of one card renamed (lib/CardPart.ts). The name is trimmed and cut to
 * fit; an empty one puts the built-in text back. A card or part Home doesn't let be renamed is
 * left as it is.
 */
export function withCardName(config: CardConfig, card: string, part: CardPart, name: string): CardConfig {
  const can = nameableParts(card);
  if (!can) return config;
  const value = typeof part === "object" && part !== null ? part : null;
  const allowed = part === null ? can.title : value ? can.values.includes(value.row) && !!value.of : can.rows.includes(part as string);
  if (!allowed) return config;
  const text = name.trim().slice(0, part === null ? CARD_NAME_LIMITS.title : CARD_NAME_LIMITS.row).trim();
  const names = cardNames(config);
  const { title, rows = {}, values = {} } = names[card] ?? {};
  const next: CardName = {
    title: part === null ? text : title,
    rows: typeof part === "string" ? setOrDrop(rows, part, text) : rows,
    values: value ? setOrDrop(values, value.row, setOrDrop(values[value.row] ?? {}, value.of, text)) : values,
  };
  const kept: CardName = Object.fromEntries(Object.entries(next).filter(([, v]) => v && (typeof v === "string" || Object.keys(v).length)));
  const { [card]: _, ...others } = names;
  return storeCardNames(config, Object.keys(kept).length ? { ...others, [card]: kept } : others);
}
