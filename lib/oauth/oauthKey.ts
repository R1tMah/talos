import { MIN_TOKEN_LENGTH } from "@/lib/connector/mcp";

let cached: { secret: string; key: Promise<CryptoKey> } | null = null;

/**
 * The HMAC key that signs every OAuth value (clients, codes, tokens), derived from
 * TALOS_MCP_TOKEN with HKDF. Nothing is stored, so rotating that token revokes every OAuth
 * session along with the ?token= URL. Null when the token is unset or too short, so nothing verifies.
 */
export function oauthKey(): Promise<CryptoKey> | null {
  const secret = process.env.TALOS_MCP_TOKEN ?? "";
  if (secret.length < MIN_TOKEN_LENGTH) return null;
  if (cached?.secret !== secret) {
    const key = (async () => {
      const ikm = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), "HKDF", false, ["deriveKey"]);
      return crypto.subtle.deriveKey(
        { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: new TextEncoder().encode("talos-mcp-oauth-v1") },
        ikm,
        { name: "HMAC", hash: "SHA-256", length: 256 },
        false,
        ["sign", "verify"],
      );
    })();
    cached = { secret, key };
  }
  return cached.key;
}
