import { OWNER_ID } from "@/lib/ownerId";
import { serviceClientFor } from "@/utils/supabase/serviceClientFor";
import { loadCustomTools } from "./loadCustomTools";
import { CONNECTOR_TOOLS } from "./registry";
import type { ConnectorDb, ConnectorTool } from "./types";

/** The tool builder's tools: owner-only, like the custom tools they make. */
const TOOL_BUILDER_TOOLS = ["propose_tool", "list_custom_tools", "talos_schema"];

/**
 * Tools only the owner gets: the tool builder, and chess, which reads the owner's chess.com
 * account (each user gets their own username in phase 3).
 */
const OWNER_ONLY_TOOLS = [...TOOL_BUILDER_TOOLS, "recent_chess_games", "chess_game_moves", "write_chess_note"];

const withDb = (tool: ConnectorTool, db: ConnectorDb): ConnectorTool => ({ ...tool, run: (_db, input, ctx) => tool.run(db, input, ctx) });

/**
 * The tools a connector session for `userId` gets. Everyone gets the code tools, which run
 * as that user (userClient, RLS), except OWNER_ONLY_TOOLS. Only the owner gets the tool
 * builder and the live custom tools: they run with the service role on the owner's behalf
 * (serviceClientFor), since custom tool functions are granted to service_role only.
 */
export async function toolsFor(userId: string, serviceFor = serviceClientFor): Promise<ConnectorTool[]> {
  if (userId !== OWNER_ID) return CONNECTOR_TOOLS.filter((t) => !OWNER_ONLY_TOOLS.includes(t.name));
  const svc = serviceFor(userId);
  return [
    ...CONNECTOR_TOOLS.map((t) => (TOOL_BUILDER_TOOLS.includes(t.name) ? withDb(t, svc) : t)),
    ...(await loadCustomTools(svc, CONNECTOR_TOOLS)).map((t) => withDb(t, svc)),
  ];
}
