import { CHESS_USERNAME, trimGame, type ChessGame } from "../chess";
import { archive, monthPath } from "../chessFetch";

/**
 * The owner's games in this month's chess.com archive, plus last month's on the 1st (UTC,
 * like the archives), so a game finished just before midnight UTC isn't missed.
 */
export async function recentChessGames(now: Date): Promise<ChessGame[]> {
  const user = CHESS_USERNAME.toLowerCase();
  const paths = now.getUTCDate() === 1 ? [monthPath(0, now), monthPath(1, now)] : [monthPath(0, now)];
  const months = await Promise.all(paths.map((p) => archive(user, p, now, true).p));
  return months.flatMap((m) => m.games ?? []).map((g) => trimGame(g)).filter((g) => g !== null);
}
