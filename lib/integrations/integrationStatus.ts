import type { IntegrationFacts } from "./IntegrationFacts";

/**
 * Whether each extra is connected, or null while unknown. Claude counts once it was approved
 * (the saved tick, from OAuth consent or its first call) or has written. The Chrome add-on
 * counts only while a token is live: a saved tick outlives a revoked token, and then it's
 * no longer connected.
 */
export function integrationStatus(f: IntegrationFacts): { connector: boolean | null; extension: boolean | null } {
  return {
    connector: f.saved.includes("connector") || (f.connectorUsed ?? null),
    extension: f.extensionToken,
  };
}
