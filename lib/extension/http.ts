// The shared front of /api/extension/* routes: origin check, token check, then the body:
// JSON, or for the resume route a PDF's raw bytes.
// A browser origin other than a Chrome extension is refused; no Origin at all (curl) is
// allowed, since the token is what guards the data.

import { accountAccess } from "@/lib/access/accountAccess";
import { createAdminClient } from "@/utils/supabase/admin";
import { userClient } from "@/utils/supabase/userClient";
import { allowedOrigin, corsHeaders } from "./cors";
import type { Outcome } from "./capture";
import { checkToken, TokenCheckUnavailable, type ExtensionDb, type TokenHit } from "./token";

/** Request bodies above this are refused before parsing (a 200,000-character description is well under it). */
export const MAX_BODY_BYTES = 1_000_000;

export async function handleExtension(req: Request, run: (db: ExtensionDb, body: unknown, userId: string) => Promise<Outcome>): Promise<Response>;
export async function handleExtension(req: Request, run: (db: ExtensionDb, body: Uint8Array, userId: string) => Promise<Outcome>, opts: { pdfUpTo: number }): Promise<Response>;
export async function handleExtension(req: Request, run: (db: ExtensionDb, body: never, userId: string) => Promise<Outcome>, opts?: { pdfUpTo: number }): Promise<Response> {
  const origin = req.headers.get("origin");
  const headers = corsHeaders(origin);
  const reply = (http: number, body: Record<string, unknown>) => Response.json(body, { status: http, headers });

  if (origin && !allowedOrigin(origin)) return reply(403, { status: "refused", error: "Not allowed from this origin." });
  const admin = createAdminClient();
  if (!admin) return reply(500, { status: "error", error: "SUPABASE_SECRET_KEY is not set." });
  let token: TokenHit | null;
  try {
    token = await checkToken(admin, req);
  } catch (e) {
    if (e instanceof TokenCheckUnavailable) return reply(503, { status: "error", error: "TALOS couldn't check the token just now. Nothing was saved; try again." });
    throw e;
  }
  if (!token) return reply(401, { status: "unauthorized", error: "Missing or revoked token. Create one at Settings > Extension." });
  // Disabling revokes the user's tokens, but a token made after that, in the hour their
  // session still works, would get through without this.
  try {
    if ((await accountAccess(admin, token.userId)).disabledAt) return reply(403, { status: "refused", error: "This TALOS account is paused." });
  } catch {
    return reply(503, { status: "error", error: "TALOS couldn't check the token just now. Nothing was saved; try again." });
  }
  // Everything after the token check acts as the token's user: RLS applies.
  let db: ExtensionDb;
  try {
    db = userClient(token.userId);
  } catch (e) {
    console.error("extension route:", e instanceof Error ? e.message : "error");
    return reply(500, { status: "error", error: "TALOS can't act for this token's user: SUPABASE_JWT_SIGNING_KEY is not set." });
  }

  const max = opts?.pdfUpTo ?? MAX_BODY_BYTES;
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > max) return reply(413, { status: "invalid", error: "Request too large." });
  let body: unknown;
  if (opts) {
    body = new Uint8Array(await req.arrayBuffer());
    if ((body as Uint8Array).length > max) return reply(413, { status: "invalid", error: "Request too large." });
  } else {
    try {
      const text = await req.text();
      if (text.length > MAX_BODY_BYTES) return reply(413, { status: "invalid", error: "Request too large." });
      body = JSON.parse(text);
    } catch {
      return reply(400, { status: "invalid", error: "Send JSON." });
    }
  }
  try {
    const out = await run(db, body as never, token.userId);
    return reply(out.http, out.body);
  } catch (e) {
    console.error("extension route:", e instanceof Error ? e.name : "error");
    return reply(500, { status: "error", error: "TALOS couldn't finish this. Nothing was reported as saved; try again." });
  }
}
