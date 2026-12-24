// No "use client": pure, so it's unit tested.

import { PREP_ACTIVITY_SUGGESTIONS } from "./PREP_ACTIVITY_SUGGESTIONS";
import type { PrepActivityType } from "./PrepEntry";

/**
 * What the activity picker shows: the user's types not archived, in their order (pass `id` on
 * log); with none at all (archived included), the suggestions by name (pass `name` on log,
 * which makes the type). Someone who archived every type gets an empty list, not suggestions
 * back: they chose to stop tracking those.
 */
export function activityTypeChoices(types: readonly PrepActivityType[]): ({ id: string; name: string } | { id: null; name: string })[] {
  if (!types.length) return PREP_ACTIVITY_SUGGESTIONS.map((name) => ({ id: null, name }));
  return [...types].filter((t) => !t.archived).sort((a, b) => a.position - b.position).map((t) => ({ id: t.id, name: t.name }));
}
