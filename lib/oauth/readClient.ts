import { unseal } from "./unseal";

export type AuthMethod = "none" | "client_secret_basic" | "client_secret_post";
export type OAuthClient = { id: string; name: string; redirectUris: string[]; authMethod: AuthMethod };

/** The registration a client_id carries, if it is one this server signed. */
export async function readClient(clientId: unknown): Promise<OAuthClient | null> {
  const p = await unseal(clientId, "client");
  if (!p || !Array.isArray(p.ru) || typeof p.n !== "string" || typeof p.am !== "string") return null;
  return { id: clientId as string, name: p.n, redirectUris: p.ru as string[], authMethod: p.am as AuthMethod };
}
