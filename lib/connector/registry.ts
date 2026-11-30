// The tools the MCP connector serves (app/api/mcp/route.ts), in the order Claude lists them.
// connector-food's log_food and today_totals (lib/connector/food.ts) join this list.

import type { ConnectorTool } from "./types";
import { undoLastTool } from "./undo";
import { logWeightTool } from "./weight";

export const CONNECTOR_TOOLS: ConnectorTool[] = [logWeightTool, undoLastTool];
