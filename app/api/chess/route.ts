import { NextResponse } from "next/server";
import { ownerDb } from "@/lib/agent/server";
import { CHESS_USERNAME, CLASSES, parseMonths, trimGame, type ChessClass, type ChessData, type ClassStats } from "@/lib/chess";
import { API, archive, FRESH_MS, getJson, monthPath, type ApiStats, type Archive } from "@/lib/chessFetch";

/** One entry per month count asked for (`?months=`), each fresh for a minute. */
const cache = new Map<number, { at: number; data: ChessData }>();

/**
 * The owner's chess.com ratings and the games in the last `?months=` monthly archives:
 * 2 by default (this month and last, so a day's rating change has the rating it started
 * from), up to 24 for looking back. Read only; nothing is stored.
 */
export async function GET(req: Request) {
  const db = await ownerDb();
  if (!db) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const params = new URL(req.url).searchParams;
  const force = params.has("refresh");
  const months = parseMonths(params.get("months"));
  const hit = cache.get(months);
  if (!force && hit && Date.now() - hit.at < FRESH_MS) return NextResponse.json(hit.data);

  const user = CHESS_USERNAME.toLowerCase();
  const now = new Date();
  try {
    const entries = Array.from({ length: months }, (_, back) => archive(user, monthPath(back, now), now, force));
    const [stats, ...monthly] = await Promise.all([getJson<ApiStats>(`${API}/${user}/stats`), ...entries.map((e) => e.p)]);
    const data: ChessData = {
      username: CHESS_USERNAME,
      stats: Object.fromEntries(
        CLASSES.map(({ key }) => {
          const s = (stats as ApiStats)[`chess_${key}`];
          return [key, { rating: s?.last?.rating ?? null, best: s?.best?.rating ?? null, record: s?.record ?? null }];
        }),
      ) as Record<ChessClass, ClassStats>,
      games: (monthly as Archive[])
        .flatMap((a) => a.games ?? [])
        .map((g) => trimGame(g))
        .filter((g) => g !== null)
        .sort((a, b) => a.end - b.end),
      months,
      fetchedAt: new Date().toISOString(),
    };
    // Fresh only as long as its live months: a reused archive already counts toward the minute.
    cache.set(months, { at: Math.min(...entries.slice(0, 2).map((e) => e.at)), data });
    return NextResponse.json(data);
  } catch (e) {
    console.error(`[chess] ${String((e as Error).message ?? e).slice(0, 200)}`);
    // Stale is better than nothing when chess.com is briefly down.
    if (hit) return NextResponse.json(hit.data);
    return NextResponse.json({ error: "Couldn't reach chess.com" }, { status: 502 });
  }
}
