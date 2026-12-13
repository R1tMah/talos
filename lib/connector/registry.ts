// The tools the MCP connector serves (app/api/mcp/route.ts), in the order Claude lists them.

import { chessTools } from "./chess";
import { customJournalTools } from "./customJournals";
import { foodTools } from "./food";
import { overviewTools } from "./overview";
import { slice2Tools } from "./slice2";
import { slice3Tools } from "./slice3";
import { toolBuilderTools } from "./toolBuilder";
import type { ConnectorTool } from "./types";
import { undoLastTool } from "./undo";
import { logWeightTool } from "./weight";

// Custom tools (lib/connector/loadCustomTools.ts) are added per request, after these.
export const CONNECTOR_TOOLS: ConnectorTool[] = [
  logWeightTool, ...foodTools, undoLastTool, ...overviewTools, ...slice2Tools, ...slice3Tools, ...chessTools,
  ...customJournalTools,
  ...toolBuilderTools(() => CONNECTOR_TOOLS.map((t) => t.name)),
];
