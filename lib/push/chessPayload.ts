import { CLASSES, type ChessGame } from "../chess";
import { chessGameHref } from "./chessGameHref";
import type { PushPayload } from "./types";

const OUTCOME = { win: "Win", loss: "Loss", draw: "Draw" } as const;

/** "Game vs X ended (Win, Blitz). Add a note?" Each game has its own tag, so two in a row both show. */
export function chessPayload(g: ChessGame): PushPayload {
  const cls = CLASSES.find((c) => c.key === g.cls)?.label ?? g.cls;
  return { title: `Game vs ${g.opp} ended (${OUTCOME[g.outcome]}, ${cls})`, body: "Add a note?", tag: `chess:${g.url}`, url: chessGameHref(g) };
}
