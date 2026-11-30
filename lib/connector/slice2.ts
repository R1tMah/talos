// Slice 2 of the Claude connector (tmp/builders/connector-spec-v2.md): saved meals and foods,
// spending, Talos Improvements and reminders, in the order Claude lists them.

import { noteTools } from "./notes";
import { reminderTools } from "./reminders";
import { savedTools } from "./saved";
import { spendingTools } from "./spending";
import type { ConnectorTool } from "./types";

export const slice2Tools: ConnectorTool[] = [...savedTools, ...spendingTools, ...noteTools, ...reminderTools];
