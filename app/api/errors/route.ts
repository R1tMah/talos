import { NextResponse } from "next/server";
import { logError } from "@/lib/errors/logError";
import { rateLimiter } from "@/lib/errors/rateLimiter";
import { sessionUser } from "@/lib/errors/sessionUser";

// Per signed-in user: enough for a few distinct crashes, not for a render loop.
const allow = rateLimiter({ limit: 20, windowMs: 10 * 60_000 });

/**
 * A client crash, posted by components/ErrorReporter.tsx and the error boundaries
 * (lib/errors/reportClientError.ts). Signed-in only: the proxy turns signed-out /api calls
 * away, and the session is who it happened to. Always answers 204 once accepted or dropped,
 * so a client never retries into a loop.
 */
export async function POST(req: Request) {
  const userId = await sessionUser(req.headers.get("cookie"));
  if (!userId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const text = await req.text().catch(() => "");
  if (text.length > 16_000) return new NextResponse(null, { status: 413 });
  if (!allow(userId)) return new NextResponse(null, { status: 429 });
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  if (typeof body !== "object" || body === null || typeof body.message !== "string") {
    return NextResponse.json({ error: "message required" }, { status: 400 });
  }
  await logError({
    source: "client",
    message: body.message,
    stack: typeof body.stack === "string" ? body.stack : null,
    digest: typeof body.digest === "string" ? body.digest : null,
    route: typeof body.route === "string" ? body.route.split(/[?#]/)[0] : null,
    userAgent: req.headers.get("user-agent"),
    userId,
  });
  return new NextResponse(null, { status: 204 });
}
