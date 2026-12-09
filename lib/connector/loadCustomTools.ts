import { customTool, type LiveCustomTool } from "./customTool";
import type { ConnectorDb, ConnectorTool } from "./types";

/**
 * The live custom tools, read on every MCP request so one the owner enables shows up in
 * Claude's next conversation without a deploy. A code tool keeps its name: a custom tool
 * named the same is left out. A failed read serves the code tools alone rather than failing them.
 */
export async function loadCustomTools(db: ConnectorDb, codeTools: ConnectorTool[]): Promise<ConnectorTool[]> {
  try {
    const { data, error } = await db.from("custom_tools").select("name, title, description, input_schema, read_only, version").eq("status", "live").order("name");
    if (error) throw new Error(error.message);
    const taken = new Set(codeTools.map((t) => t.name));
    return ((data ?? []) as LiveCustomTool[]).filter((r) => !taken.has(r.name)).map(customTool);
  } catch (e) {
    console.error("mcp custom tools:", e);
    return [];
  }
}
