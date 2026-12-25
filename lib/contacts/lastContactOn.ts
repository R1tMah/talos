// No "use client": pure, so it's unit tested.

/**
 * "Last contact": the latest date among the contact's live interactions, or null when there
 * are none. Never stored, so removing or undoing an interaction moves it back on its own.
 */
export function lastContactOn(interactions: readonly { occurredOn: string }[]): string | null {
  let last: string | null = null;
  for (const i of interactions) if (last === null || i.occurredOn > last) last = i.occurredOn;
  return last;
}
