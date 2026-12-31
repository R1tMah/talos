import { closest } from "../../fuzzy";
import type { PendingExp } from "./PendingExp";

/** The pending items a phrase means: one clear match, a few close ones, or none. */
export function pickPending(said: string, pending: PendingExp[]) {
  const hits = closest(said, pending, (e) => [e.title]);
  if (!hits.length) return { kind: "none" as const };
  if (hits.length > 1 && hits[1].score > hits[0].score - 0.15) return { kind: "ambiguous" as const, items: hits.map((h) => h.item) };
  return { kind: "one" as const, item: hits[0].item };
}
