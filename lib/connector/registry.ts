// The tools the MCP connector serves (app/api/mcp/route.ts), in the order Claude lists them.

import { foodTools } from "./food";
import { overviewTools } from "./overview";
import { slice2Tools } from "./slice2";
import { slice3Tools } from "./slice3";
import type { ConnectorTool } from "./types";
import { undoLastTool } from "./undo";
import { logWeightTool } from "./weight";

export const CONNECTOR_TOOLS: ConnectorTool[] = [logWeightTool, ...foodTools, undoLastTool, ...overviewTools, ...slice2Tools, ...slice3Tools];
