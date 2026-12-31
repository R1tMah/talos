import { NextResponse } from "next/server";
import { sessionUser } from "@/lib/agent/server";
import type { Db } from "@/lib/agent/tools/Db";
import type { Feature } from "./Feature";
import { featureOn } from "./featureOn";

/**
 * For a route behind a switch: the signed-in user's client and id when their switch is on;
 * else the response to send instead (401 signed out, 403 switched off).
 */
export async function featureSession(feature: Feature): Promise<{ db: Db; userId: string } | NextResponse> {
  const s = await sessionUser();
  if (!s) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!(await featureOn(s.db, s.userId, feature))) {
    return NextResponse.json({ error: `${feature} is switched off for this account. Turn it on in Settings.`, off: feature }, { status: 403 });
  }
  return s;
}
