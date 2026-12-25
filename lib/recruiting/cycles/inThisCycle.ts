// No "use client": pure, so it's unit tested.

import { recruitingCycleOf } from "./recruitingCycleOf";

/**
 * Whether an opportunity belongs to today's recruiting cycle: applied on or after its July 1, or
 * not applied at all (a saved role). What "Active opportunities" and "Offers now" count, so an
 * application left open from an earlier cycle isn't counted as active now.
 */
export function inThisCycle(o: { appliedOn: string | null }, today: string) {
  return o.appliedOn == null || o.appliedOn >= recruitingCycleOf(today).from;
}
