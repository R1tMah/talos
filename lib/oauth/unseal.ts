import { oauthKey } from "./oauthKey";
import type { SealKind } from "./seal";

/** The payload of a value `seal` made, if its signature holds, its kind matches and it hasn't expired. */
export async function unseal(value: unknown, typ: SealKind): Promise<Record<string, unknown> | null> {
  const key = oauthKey();
  if (!key || typeof value !== "string" || value.length > 8192) return null;
  const [body, sig, extra] = value.split(".");
  if (!body || !sig || extra !== undefined) return null;
  const ok = await crypto.subtle.verify("HMAC", await key, Buffer.from(sig, "base64url"), new TextEncoder().encode(body));
  if (!ok) return null;
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  if (p.typ !== typ) return null;
  if (p.exp !== undefined && !(typeof p.exp === "number" && p.exp > Date.now() / 1000)) return null;
  return p;
}
