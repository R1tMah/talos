import { NextResponse } from "next/server";
import { ownerDb } from "@/lib/agent/server";
import { CHESS_USERNAME } from "@/lib/chess";
import { exportGameOf, ratingsOf } from "@/lib/chessExport";
import { API, archive, getJson, type ApiStats } from "@/lib/chessFetch";

/**
 * Chess's export, one chess.com request per call so the client can go month by month
 * (chess.com asks clients not to fire requests in parallel) and show how far it's got.
 * Without `?month=`: the current ratings and every month that has an archive, newest
 * first. With `?month=2024/03`: that month's games (`&pgn=1` adds the moves). Finished
 * months come from the archive cache /api/chess shares. Read only; nothing is stored.
 */
export async function GET(req: Request) {
  const db = await ownerDb();
  if (!db) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const params = new URL(req.url).searchParams;
  const month = params.get("month");
  const user = CHESS_USERNAME.toLowerCase();
  try {
    if (month != null) {
      if (!/^\d{4}\/(0[1-9]|1[0-2])$/.test(month)) return NextResponse.json({ error: "bad month" }, { status: 400 });
      const pgn = params.get("pgn") === "1";
      const { games } = await archive(user, month, new Date(), false).p;
      return NextResponse.json({ games: (games ?? []).map((g) => exportGameOf(g, pgn)).filter((g) => g !== null) });
    }
    const [stats, list] = await Promise.all([
      getJson<ApiStats>(`${API}/${user}/stats`),
      getJson<{ archives?: string[] }>(`${API}/${user}/games/archives`),
    ]);
    const months = (list.archives ?? [])
      .map((url) => url.match(/(\d{4}\/\d{2})$/)?.[1])
      .filter((m) => m != null)
      .sort()
      .reverse();
    return NextResponse.json({ ratings: ratingsOf(stats), months });
  } catch (e) {
    console.error(`[chess export] ${String((e as Error).message ?? e).slice(0, 200)}`);
    return NextResponse.json({ error: "Couldn't reach chess.com" }, { status: 502 });
  }
}
