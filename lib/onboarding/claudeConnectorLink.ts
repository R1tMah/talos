const CLAUDE_CONNECTORS = "https://claude.ai/customize/connectors";

/**
 * Deep-link to Claude's "Add custom connector" modal with Talos and its MCP URL pre-filled;
 * falls back to the connectors page before the client origin is known.
 */
export function claudeConnectorLink(mcpUrl: string): string {
  if (!mcpUrl) return CLAUDE_CONNECTORS;
  const params = new URLSearchParams({
    modal: "add-custom-connector",
    connectorName: "Talos",
    connectorUrl: mcpUrl,
  });
  return `${CLAUDE_CONNECTORS}?${params.toString()}`;
}
