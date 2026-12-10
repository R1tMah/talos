// Checks that the Data API trusts JWTs signed with SUPABASE_JWT_SIGNING_KEY (multi-user phase 2).
// Read-only: it calls default_user_id() as the owner, once with each role the app signs for.
//
//   node --env-file=.env.local scripts/check-signing-key.mjs
//
// Both lines must print the owner's id. "invalid JWT" or a 401 means the key isn't imported
// and rotated in yet (Supabase dashboard > JWT Keys), or the env var holds a different key.
// The signing mirrors utils/supabase/mintAccessToken.ts.

import { createPrivateKey, randomUUID, sign } from "node:crypto";

const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const apikey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const jwk = JSON.parse(process.env.SUPABASE_JWT_SIGNING_KEY ?? "null");
if (!url || !apikey || !jwk?.kid) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and SUPABASE_JWT_SIGNING_KEY (the JWK with its kid).");
  process.exit(1);
}
const alg = jwk.alg ?? (jwk.kty === "EC" ? "ES256" : "RS256");
const key = createPrivateKey({ key: jwk, format: "jwk" });
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");

function token(role) {
  const iat = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg, typ: "JWT", kid: jwk.kid })}.${b64({ iss: `${url}/auth/v1`, aud: "authenticated", sub: OWNER, role, iat, exp: iat + 60, jti: randomUUID(), is_anonymous: false })}`;
  const sig = sign("sha256", Buffer.from(body), alg === "ES256" ? { key, dsaEncoding: "ieee-p1363" } : key);
  return `${body}.${sig.toString("base64url")}`;
}

let ok = true;
for (const role of ["authenticated", "service_role"]) {
  const res = await fetch(`${url}/rest/v1/rpc/default_user_id`, {
    method: "POST",
    headers: { apikey, authorization: `Bearer ${token(role)}`, "content-type": "application/json" },
    body: "{}",
  });
  const text = await res.text();
  const good = res.ok && JSON.parse(text) === OWNER;
  ok &&= good;
  console.log(`${good ? "ok  " : "FAIL"} ${role}: ${res.status} ${text.slice(0, 200)}`);
}
process.exit(ok ? 0 : 1);
