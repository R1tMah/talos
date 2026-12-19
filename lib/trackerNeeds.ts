import type { TabKey } from "./tabs";

/**
 * What a tracker still needs before it shows anything, for the tracker pickers, or null. Chess has
 * no card until a chess.com username is set (and no example card on purpose), so switching it on
 * alone changes nothing. `chessKey` is useArchivedTabs': undefined while loading or after a failed
 * read, when nothing is said, and null once we know there's no username.
 */
export function trackerNeeds(key: TabKey, chessKey: string | null | undefined): string | null {
  return key === "chess" && chessKey === null ? "Needs your chess.com username, set in Settings > Features." : null;
}
