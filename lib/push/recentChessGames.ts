import { trimGame, type ChessGame } from "../chess";
import { archive, monthPath } from "../chessFetch";

/**
 * A player's games in this month's chess.com archive, plus last month's on the 1st (UTC,
 * like the archives), so a game finished just before midnight UTC isn't missed.
 */
export async function recentChessGames(username: string, now: Date): Promise<ChessGame[]> {
  const user = username.toLowerCase();
  const paths = now.getUTCDate() === 1 ? [monthPath(0, now), monthPath(1, now)] : [monthPath(0, now)];
  const months = await Promise.all(paths.map((p) => archive(user, p, now, true).p));
  return months.flatMap((m) => m.games ?? []).map((g) => trimGame(g, username)).filter((g) => g !== null);
}
