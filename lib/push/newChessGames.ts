import type { ChessGame } from "../chess";

/**
 * Which games to announce, and the new high-water mark (push_settings.chess_since).
 * The first run (since null) announces nothing and marks the newest game, so years of
 * history never fire. With no games yet it marks now. (Not now in both cases: chess.com
 * lists a game a minute or two after it ends, and one ending just before the first run
 * would be skipped.) After that, every game ending after
 * the mark is new, oldest first.
 */
export function newChessGames(games: ChessGame[], since: number | null, nowSec: number): { since: number; fresh: ChessGame[] } {
  if (since == null) return { since: games.length ? Math.max(...games.map((g) => g.end)) : nowSec, fresh: [] };
  const fresh = games.filter((g) => g.end > since).sort((a, b) => a.end - b.end);
  return { since: fresh.at(-1)?.end ?? since, fresh };
}
