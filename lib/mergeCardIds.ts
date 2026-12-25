import { MERGED_CARDS } from "./MERGED_CARDS";

const merged = (id: string) => MERGED_CARDS[id] ?? id;

/**
 * Saved card ids (a dashboard order or a group's members) with every merged card read as the card
 * it's in now, each id once, at its first place. A Once-in-a-while marker (`@swap/<id>`) follows
 * its card. Everything else stays as it is.
 */
export function mergeCardIds(ids: readonly string[]): string[] {
  return [...new Set(ids.map((id) => (id.startsWith("@swap/") ? `@swap/${merged(id.slice(6))}` : merged(id))))];
}
