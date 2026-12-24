// No "use client": pure, so it's unit tested.

import { EVENT_KIND_DEFAULTS } from "./EVENT_KIND_DEFAULTS";

/**
 * What a kind picker offers: the defaults, then every other kind the user has used (as they
 * wrote it, first spelling seen, in the order given), so an 'OA' user still finds 'OA'.
 */
export function eventKindChoices(used: readonly string[]): string[] {
  const out: string[] = [...EVENT_KIND_DEFAULTS];
  const seen = new Set(out.map((k) => k.toLowerCase()));
  for (const k of used) {
    const t = k.trim();
    if (t && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      out.push(t);
    }
  }
  return out;
}
