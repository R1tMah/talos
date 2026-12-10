/** A public metadata document: any origin may read it (browser-based MCP clients and inspectors do). */
export const metadataResponse = (body: Record<string, unknown>) =>
  Response.json(body, { headers: { "access-control-allow-origin": "*", "cache-control": "public, max-age=3600" } });
