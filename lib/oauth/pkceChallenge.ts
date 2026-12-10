import { createHash } from "node:crypto";

/** PKCE S256: base64url(SHA-256(verifier)). */
export const pkceChallenge = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");
