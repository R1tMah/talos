/**
 * The marker the data layer puts where a journal entry's or a Season's text would be, when the
 * account has private journals on and this device hasn't unlocked.
 *
 * PLACEHOLDER until private-journals-core defines the real marker: the screens only ever ask
 * this function, so matching core's shape is a change here alone.
 */
export type LockedText = { locked: true };

export function isLockedText(text: unknown): text is LockedText {
  return typeof text === "object" && text !== null && (text as { locked?: unknown }).locked === true;
}
