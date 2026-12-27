/**
 * Whether a journal entry, a Season or a Season update (or its text) came back locked: the
 * account has private journals on and this device hasn't unlocked. Screens pass both the row and
 * its text, so either shape counts.
 *
 * private-journals-core marks a locked journal entry on the row (`locked: true`, with the body
 * empty and the title null). Its Season shape wasn't settled when this was written: a row flag
 * or `{ locked: true }` in place of the text both match here, and anything else is a change to
 * this function alone.
 */
export type LockedText = { locked: true };

export function isLockedText(text: unknown): text is LockedText {
  return typeof text === "object" && text !== null && (text as { locked?: unknown }).locked === true;
}
