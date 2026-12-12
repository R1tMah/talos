import { blockAt, orderByTime } from "./schedule";

/**
 * The Watch cards' order, and the block of the day to label it with. The owner's follows their
 * routine (lib/watch/schedule.ts, which matches their own card names); anyone else's is the
 * order they added cards in, with no block.
 */
export function watchOrder<T extends { title: string; position: number; createdAt: string }>(
  sources: readonly T[], now: Date, owner: boolean,
): { cards: T[]; block: { name: string; until: string | null } | null } {
  if (owner) {
    const { block, until } = blockAt(now);
    return { cards: orderByTime(sources, now), block: { name: block.name, until } };
  }
  const cards = [...sources].sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt));
  return { cards, block: null };
}
