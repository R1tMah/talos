// The Chrome extension's sign-in: a personal token a user creates at Settings > Extension
// (create_extension_token, shown once). Only its SHA-256 is stored. It's accepted by
// /api/extension/* and nothing else: the proxy lets that path through without a session,
// and these routes check the token, then act as the user it belongs to.

import { createHash, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

export type ExtensionDb = SupabaseClient<Database>;

/** What create_extension_token hands out: a prefix and 64 hex characters. */
export const TOKEN_RE = /^talos_ext_[0-9a-f]{64}$/;

export const hashToken = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");

/** The token from `Authorization: Bearer <token>`, or null. */
export function bearer(req: Request): string | null {
  const m = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)\s*$/i);
  return m ? m[1] : null;
}

type TokenRow = { id: string; user_id: string; token_hash: string; revoked_at: string | null };

/** A live token and the user it belongs to. */
export type TokenHit = { id: string; userId: string };

/**
 * The live token the presented one hashes to, and its user, or null. Every live hash is
 * compared in constant time (equal-length digests), and the loop doesn't stop early.
 */
export function matchToken(presented: string | null, rows: TokenRow[]): TokenHit | null {
  if (!presented || !TOKEN_RE.test(presented)) return null;
  const sent = Buffer.from(hashToken(presented), "hex");
  let hit: TokenHit | null = null;
  for (const r of rows) {
    if (r.revoked_at != null || !/^[0-9a-f]{64}$/.test(r.token_hash) || !r.user_id) continue;
    if (timingSafeEqual(sent, Buffer.from(r.token_hash, "hex")) && hit == null) hit = { id: r.id, userId: r.user_id };
  }
  return hit;
}

/** The token store couldn't be read: the request is refused, but as a temporary failure, not a bad token. */
export class TokenCheckUnavailable extends Error {}

/**
 * Checks the request's bearer token against every user's live hashes (`db` is the service key
 * with no user) and stamps last_used_at. Null when it isn't valid; throws TokenCheckUnavailable
 * when the hashes can't be read (fail closed).
 */
export async function checkToken(db: ExtensionDb, req: Request): Promise<TokenHit | null> {
  const presented = bearer(req);
  if (!presented || !TOKEN_RE.test(presented)) return null;
  const { data, error } = await db.from("extension_tokens").select("id, user_id, token_hash, revoked_at").is("revoked_at", null);
  if (error) {
    console.error("extension token check:", error.code);
    throw new TokenCheckUnavailable("token store unavailable");
  }
  const hit = matchToken(presented, (data ?? []) as TokenRow[]);
  if (hit) {
    const { error: e } = await db.from("extension_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", hit.id);
    if (e) console.error("extension token last_used_at:", e.code);
  }
  return hit;
}
