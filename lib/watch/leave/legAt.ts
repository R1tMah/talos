import type { CommuteLeg, TransitConfig } from "../types";

/** The leg for a local "HH:MM": before switch_at the first, from it the second; flip swaps them. */
export function legAt(c: TransitConfig, hhmm: string, flip: boolean): CommuteLeg {
  const after = hhmm >= c.switch_at;
  return after !== flip ? c.after_switch : c.before_switch;
}
