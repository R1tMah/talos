import { NextResponse } from "next/server";
import { sessionUser } from "@/lib/agent/server";
import type { Db } from "@/lib/agent/tools/Db";

/** For an owner-only route: the owner's session client and id, or the response to send instead (401 signed out, 403 anyone else). */
export async function ownerDb(): Promise<{ db: Db; userId: string } | NextResponse> {
  const s = await sessionUser();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data, error } = await s.db.rpc("is_owner");
  if (error || data !== true) return NextResponse.json({ error: "only the owner can do this" }, { status: 403 });
  return s;
}
