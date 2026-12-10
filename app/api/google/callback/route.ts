import { timingSafeEqual } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { featureSession } from "@/lib/features/featureSession";
import { connect, STATE_COOKIE } from "@/lib/google/calendar";
import { googleAccountFor } from "@/lib/google/googleAccountFor";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Google sends the user back here after sign-in. Stores the token, then returns to the app. */
export async function GET(req: NextRequest) {
  let saved: { state?: string; back?: string } = {};
  try {
    saved = JSON.parse(req.cookies.get(STATE_COOKIE)?.value ?? "{}");
  } catch {}
  const back = saved.back ?? "/watch";
  const done = (result: "connected" | "denied" | "failed") => {
    const url = new URL(back, req.nextUrl.origin);
    url.searchParams.set("google", result);
    const res = NextResponse.redirect(url);
    res.cookies.delete({ name: STATE_COOKIE, path: "/api/google" });
    return res;
  };

  const p = req.nextUrl.searchParams;
  if (p.get("error")) return done("denied"); // the user pressed Cancel on Google's screen
  const code = p.get("code"), state = p.get("state");
  if (!code || !state || !saved.state || !same(state, saved.state)) return done("failed");
  const s = await featureSession("google");
  if (s instanceof NextResponse) return s;

  try {
    await connect(googleAccountFor(s.userId), req.nextUrl.origin, code);
    return done("connected");
  } catch (e) {
    console.error(`[google] connect failed: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300));
    return done("failed");
  }
}
