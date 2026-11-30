// Slice 3 of the connector (tmp/builders/connector-spec-v2.md): recruiting, LeetCode and the
// interview-day sheet, in the order the connector lists them.

import { interviewTools } from "./interview";
import { leetcodeTools } from "./leetcode";
import { recruitingTools } from "./recruiting";
import type { ConnectorTool } from "./types";

export const slice3Tools: ConnectorTool[] = [...recruitingTools, ...leetcodeTools, ...interviewTools];
