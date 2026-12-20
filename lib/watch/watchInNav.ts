import { canHaveWatch } from "./canHaveWatch";

/**
 * Whether Watch is in the bottom bar: for someone who can have it and hasn't turned it off.
 * Unknown (null) counts as on, so it doesn't vanish while the switch is read.
 */
export const watchInNav = (owner: boolean | null, betaWatch: boolean, on: boolean | null) =>
  canHaveWatch(owner, betaWatch) && on !== false;
