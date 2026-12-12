import { archivedTabsOf } from "@/lib/archivedTabsOf";
import { chessUsername } from "@/lib/chessUsername";
import { featureOn } from "@/lib/features/featureOn";
import { serviceClientFor } from "@/utils/supabase/serviceClientFor";
import { loadCustomTools } from "./loadCustomTools";
import { CONNECTOR_TOOLS } from "./registry";
import type { ConnectorDb, ConnectorTool } from "./types";

/** The tool builder's tools: only with the custom_tools switch on (the owner's alone). */
const TOOL_BUILDER_TOOLS = ["propose_tool", "list_custom_tools", "talos_schema"];

/** Chess reads the user's own chess.com account: only once they've set its username. */
const CHESS_TOOLS = ["recent_chess_games", "chess_game_moves", "write_chess_note"];

/**
 * Talos Improvements is the owner's (lib/ownerOnlyTabs.ts): offered only while the user's talos
 * tab isn't archived, which the database keeps it for everyone else (20261213150000). Not when
 * the read fails, like a switch.
 */
const TALOS_TOOL = "add_talos_improvement";

const withDb = (tool: ConnectorTool, db: ConnectorDb): ConnectorTool => ({ ...tool, run: (_db, input, ctx) => tool.run(db, input, ctx) });

/**
 * The tools a connector session for `userId` gets. Everyone gets the code tools, which run
 * as that user (userClient, RLS); chess only with a chess.com username in their settings, and
 * add_talos_improvement only while their talos tab isn't archived. With
 * the custom_tools switch on (only ever the owner's), the tool builder and the live custom
 * tools too: they run with the service role on the user's behalf (serviceClientFor), since
 * custom tool functions are granted to service_role only.
 */
export async function toolsFor(userId: string, serviceFor = serviceClientFor): Promise<ConnectorTool[]> {
  const svc = serviceFor(userId);
  const [builder, chess, archived] = await Promise.all([featureOn(svc, userId, "custom_tools"), chessUsername(svc, userId), archivedTabsOf(svc, userId)]);
  const talos = !!archived && !archived.has("talos");
  const code = CONNECTOR_TOOLS.filter(
    (t) => (builder || !TOOL_BUILDER_TOOLS.includes(t.name)) && (chess || !CHESS_TOOLS.includes(t.name)) && (talos || t.name !== TALOS_TOOL),
  );
  if (!builder) return code;
  return [
    ...code.map((t) => (TOOL_BUILDER_TOOLS.includes(t.name) ? withDb(t, svc) : t)),
    ...(await loadCustomTools(svc, CONNECTOR_TOOLS)).map((t) => withDb(t, svc)),
  ];
}
