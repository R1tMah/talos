import { oauthKey } from "./oauthKey";

/** The kinds of signed value, so one can never stand in for another (a code used as a token). */
export type SealKind = "client" | "consent" | "code" | "access" | "refresh";

/**
 * A signed, self-contained value: base64url(JSON).base64url(HMAC). `exp` is in seconds;
 * omitted, the value never expires (client registrations). `iat` is when it was made, in
 * milliseconds: nothing is stored, so it's how a revoke (account_access) tells old tokens
 * from new. Null when there is no key.
 */
export async function seal(typ: SealKind, data: Record<string, unknown>, ttlSeconds?: number): Promise<string | null> {
  const key = oauthKey();
  if (!key) return null;
  const payload = { ...data, typ, iat: Date.now(), ...(ttlSeconds ? { exp: Math.floor(Date.now() / 1000) + ttlSeconds } : {}) };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = await crypto.subtle.sign("HMAC", await key, new TextEncoder().encode(body));
  return `${body}.${Buffer.from(sig).toString("base64url")}`;
}
