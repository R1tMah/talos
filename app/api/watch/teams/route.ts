import { NextResponse } from "next/server";
import { watchSession } from "@/lib/watch/watchSession";
import { fetchTeams } from "@/lib/watch/adapters";

const SLUG = /^[a-z0-9.-]{1,24}$/;

/** A league's teams for the Team source's picker: GET ?sport=basketball&league=nba. */
export async function GET(req: Request) {
  const session = await watchSession();
  if (session instanceof NextResponse) return session;
  const { db } = session;
  const q = new URL(req.url).searchParams;
  const [sport, league] = ["sport", "league"].map((k) => (q.get(k) ?? "").toLowerCase());
  if (![sport, league].every((v) => SLUG.test(v))) return NextResponse.json({ error: "bad league" }, { status: 400 });
  try {
    return NextResponse.json({ teams: await fetchTeams({ sport, league }) });
  } catch (e) {
    return NextResponse.json({ error: (e instanceof Error ? e.message : String(e)).slice(0, 200) }, { status: 502 });
  }
}
