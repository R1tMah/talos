import type { Intent } from "./types";

/**
 * Whether the daily targets screen is part of this user's setup: only for "Get in shape".
 * Weight and Nutrition are always on, so the intent answer is the only signal. A user with no
 * answers saved got past the intent step before it existed, and keeps the screen.
 */
export function targetsShown(intents: readonly Intent[]): boolean {
  return intents.length === 0 || intents.includes("shape");
}
