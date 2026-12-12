import { ARCHIVABLE } from "@/lib/tabs";

/**
 * The tabs step's picks on arrival. A first visit starts with Long Term, where the new
 * season lives, and nothing else: an empty Tabs screen is easier to grow than a full one is
 * to prune. A return shows what was picked last time.
 */
export function startingPicks(saved: readonly string[]): string[] {
  const picked = ARCHIVABLE.map((t) => t.key as string).filter((k) => saved.includes(k));
  return saved.length ? picked : ["longterm"];
}
