// The JWTs the server signs to act as one user (utils/supabase/mintAccessToken.ts): signed with
// the imported key, verifiable with its public half, carrying the claims PostgREST and auth.uid() read.

import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mintAccessToken } from "@/utils/supabase/mintAccessToken";

const USER = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";

function key(type: "ec" | "rsa") {
  const { privateKey } = type === "ec"
    ? generateKeyPairSync("ec", { namedCurve: "P-256" })
    : generateKeyPairSync("rsa", { modulusLength: 2048 });
  return { ...privateKey.export({ format: "jwk" }), kid: `kid-${type}`, ...(type === "ec" ? { alg: "ES256" } : {}) };
}

const parts = (jwt: string) => {
  const [h, p, s] = jwt.split(".");
  return { header: JSON.parse(Buffer.from(h, "base64url").toString()), payload: JSON.parse(Buffer.from(p, "base64url").toString()), signed: `${h}.${p}`, sig: Buffer.from(s, "base64url") };
};

afterEach(() => vi.unstubAllEnvs());

describe("mintAccessToken", () => {
  it.each(["ec", "rsa"] as const)("signs with the %s key, verifiably, as the user", (type) => {
    const jwk = key(type);
    vi.stubEnv("SUPABASE_JWT_SIGNING_KEY", JSON.stringify(jwk));
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://ref.supabase.co");
    const now = Date.parse("2026-12-10T12:00:00Z");
    const t = parts(mintAccessToken(USER, "authenticated", 600, now));
    expect(t.header).toEqual({ alg: type === "ec" ? "ES256" : "RS256", typ: "JWT", kid: `kid-${type}` });
    expect(t.payload).toMatchObject({ sub: USER, role: "authenticated", aud: "authenticated", iss: "https://ref.supabase.co/auth/v1", iat: now / 1000, exp: now / 1000 + 600 });
    const pub = createPublicKey({ key: jwk as never, format: "jwk" });
    const ok = type === "ec"
      ? verify("sha256", Buffer.from(t.signed), { key: pub, dsaEncoding: "ieee-p1363" }, t.sig)
      : verify("sha256", Buffer.from(t.signed), pub, t.sig);
    expect(ok).toBe(true);
    // A changed claim no longer verifies.
    const forged = Buffer.from(JSON.stringify({ ...t.payload, sub: "440421a2-aa8b-4990-875e-f1433dd8be01" })).toString("base64url");
    expect(verify("sha256", Buffer.from(`${t.signed.split(".")[0]}.${forged}`), type === "ec" ? { key: pub, dsaEncoding: "ieee-p1363" } : pub, t.sig)).toBe(false);
  });

  it("the service-role variant keeps the user as sub", () => {
    vi.stubEnv("SUPABASE_JWT_SIGNING_KEY", JSON.stringify(key("ec")));
    expect(parts(mintAccessToken(USER, "service_role")).payload).toMatchObject({ sub: USER, role: "service_role" });
  });

  it("refuses without a usable key, rather than acting as nobody", () => {
    for (const v of ["", "not json", JSON.stringify({ ...key("ec"), kid: undefined }), JSON.stringify({ kty: "oct", k: "abc", kid: "x" })]) {
      vi.stubEnv("SUPABASE_JWT_SIGNING_KEY", v);
      expect(() => mintAccessToken(USER, "authenticated")).toThrow(/SUPABASE_JWT_SIGNING_KEY/);
    }
  });

  it("refuses anything but a user id as sub", () => {
    vi.stubEnv("SUPABASE_JWT_SIGNING_KEY", JSON.stringify(key("ec")));
    for (const bad of ["", "owner", `${USER}x`, "*"]) expect(() => mintAccessToken(bad, "authenticated")).toThrow(/not a user id/);
  });
});
