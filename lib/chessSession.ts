import { NextResponse } from "next/server";
import { sessionUser } from "@/lib/agent/server";
import type { Db } from "@/lib/agent/tools/Db";
import { chessUsername } from "./chessUsername";

/**
 * For the chess routes: the signed-in user and their chess.com username; else the response to
 * send instead (401 signed out, 403 no username set: chess is off for them).
 */
export async function chessSession(): Promise<{ db: Db; userId: string; username: string } | NextResponse> {
  const s = await sessionUser();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const username = await chessUsername(s.db, s.userId);
  if (!username) return NextResponse.json({ error: "Chess is off: set your chess.com username in Settings.", off: "chess" }, { status: 403 });
  return { ...s, username };
}
