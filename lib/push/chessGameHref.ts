import type { ChessGame } from "../chess";

/** Where tapping a game's notification goes: the Chess tab on that game's day, its note open. */
export const chessGameHref = (g: Pick<ChessGame, "url" | "end">) => `/tabs/chess?game=${encodeURIComponent(g.url)}&end=${g.end}`;
