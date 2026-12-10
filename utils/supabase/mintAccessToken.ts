import { createPrivateKey, randomUUID, sign, type KeyObject } from "node:crypto";

type SigningKey = { key: KeyObject; kid: string; alg: "ES256" | "RS256" };

let parsed: { source: string; key: SigningKey | null } | null = null;

/**
 * The private signing key from SUPABASE_JWT_SIGNING_KEY: the JWK `supabase gen signing-key`
 * prints, imported into the project's JWT signing keys and rotated in, so the Data API trusts
 * what's signed with it. Null when unset or unreadable.
 */
function signingKey(): SigningKey | null {
  const source = process.env.SUPABASE_JWT_SIGNING_KEY ?? "";
  if (parsed?.source === source) return parsed.key;
  let key: SigningKey | null = null;
  try {
    const jwk = JSON.parse(source) as { kid?: unknown; alg?: unknown; kty?: unknown };
    const alg = jwk.alg ?? (jwk.kty === "EC" ? "ES256" : jwk.kty === "RSA" ? "RS256" : null);
    if (typeof jwk.kid === "string" && (alg === "ES256" || alg === "RS256")) {
      key = { key: createPrivateKey({ key: jwk as never, format: "jwk" }), kid: jwk.kid, alg };
    }
  } catch {
    key = null;
  }
  parsed = { source, key };
  return key;
}

const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");

/**
 * A short-lived access token for the Data API that acts as `userId`. With role
 * "authenticated" it's what that user's own session would carry, so RLS applies. With
 * "service_role" RLS doesn't, but auth.uid() is still the user, so column defaults and
 * functions that go by auth.uid() write as them. Throws when no signing key is set: a
 * request must never fall back to acting as nobody (or everybody).
 */
export function mintAccessToken(userId: string, role: "authenticated" | "service_role", ttlSeconds = 600, now = Date.now()): string {
  const k = signingKey();
  if (!k) throw new Error("SUPABASE_JWT_SIGNING_KEY is not set (or isn't a private ES256/RS256 JWK with a kid).");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) throw new Error("mintAccessToken: not a user id");
  const iat = Math.floor(now / 1000);
  const header = b64({ alg: k.alg, typ: "JWT", kid: k.kid });
  const payload = b64({
    iss: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`,
    aud: "authenticated",
    sub: userId,
    role,
    iat,
    exp: iat + ttlSeconds,
    jti: randomUUID(),
    is_anonymous: false,
  });
  const signature = sign("sha256", Buffer.from(`${header}.${payload}`),
    k.alg === "ES256" ? { key: k.key, dsaEncoding: "ieee-p1363" } : k.key);
  return `${header}.${payload}.${signature.toString("base64url")}`;
}
