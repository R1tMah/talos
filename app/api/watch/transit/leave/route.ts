import { NextResponse } from "next/server";
import { watchSession } from "@/lib/watch/watchSession";
import { fetchLeavePlan } from "@/lib/watch/adapters";
import type { TransitConfig } from "@/lib/watch/types";

/**
 * Scheduled trains for a planned leave time on a transit source: GET ?id=<source>&at=HH:MM&flip=1.
 * Not stored. Timetables change rarely, so the MBTA answer is cached a few minutes.
 */
export async function GET(req: Request) {
  const session = await watchSession();
  if (session instanceof NextResponse) return session;
  const { db } = session;
  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  const at = url.searchParams.get("at") ?? "";
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(at)) return NextResponse.json({ error: "at must be HH:MM" }, { status: 400 });

  const { data: source } = await db.from("watch_sources").select("kind, config").eq("id", id).maybeSingle();
  if (!source || source.kind !== "transit") return NextResponse.json({ error: "not found" }, { status: 404 });
  try {
    const plan = await fetchLeavePlan(source.config as unknown as TransitConfig, at, url.searchParams.get("flip") === "1");
    return NextResponse.json(plan);
  } catch (e) {
    return NextResponse.json({ error: (e instanceof Error ? e.message : String(e)).slice(0, 200) }, { status: 502 });
  }
}
