import { oauthKey } from "./oauthKey";

/** A confidential client's secret: an HMAC of its client_id, so it needs no storage. */
export async function clientSecret(clientId: string): Promise<string | null> {
  const key = oauthKey();
  if (!key) return null;
  const sig = await crypto.subtle.sign("HMAC", await key, new TextEncoder().encode(`client-secret:${clientId}`));
  return Buffer.from(sig).toString("base64url");
}
