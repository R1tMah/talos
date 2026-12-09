// A live custom tool (supabase/migrations/20261209120000_custom_tools.sql) as a ConnectorTool:
// its row gives the name, description and schema, and run_custom_tool runs its function.

import type { Json } from "@/lib/database.types";
import { refused } from "./args";
import { customToolOutcome } from "./customToolOutcome";
import type { ConnectorTool } from "./types";

export type LiveCustomTool = {
  name: string;
  title: string;
  description: string;
  input_schema: unknown;
  read_only: boolean;
  version: number;
};

const SOURCE_TEXT = { type: "string", description: "The owner's message, copied exactly." };

export function customTool(row: LiveCustomTool): ConnectorTool {
  const schema = { ...(row.input_schema as Record<string, unknown>) };
  // Every write takes the owner's words, as the code tools do, so the actions rows it logs
  // get them stamped (recordSourceText) whether or not the body asked for them.
  if (!row.read_only) {
    const props = (schema.properties ?? {}) as Record<string, unknown>;
    const required = Array.isArray(schema.required) ? (schema.required as string[]) : [];
    schema.properties = { ...props, source_text: props.source_text ?? SOURCE_TEXT };
    schema.required = required.includes("source_text") ? required : [...required, "source_text"];
  }
  return {
    name: row.name,
    title: row.title,
    description: `${row.description} (Custom tool, version ${row.version}.)`,
    annotations: { readOnlyHint: row.read_only, destructiveHint: !row.read_only },
    inputSchema: schema,
    async run(db, input) {
      const { data, error } = await db.rpc("run_custom_tool", { p_name: row.name, p_args: input as Json });
      // A database error rolls the whole call back, so nothing it wrote stays. Its message goes
      // to Claude, which is how a broken tool gets fixed (propose_tool with a new version).
      if (error?.code) {
        return refused(`${row.name} failed in the database, so nothing was saved: ${error.message}`, "tool_error");
      }
      if (error) throw new Error(`run_custom_tool: ${error.message}`);
      const outcome = customToolOutcome(data);
      if (outcome) return outcome;
      // Its function finished, so whatever it wrote is kept: say so rather than "nothing saved".
      return refused(
        `${row.name} returned something that isn't a TALOS result, so it can't be reported as saved: ${JSON.stringify(data).slice(0, 300)}. ` +
          "It may have written anyway: check before trying again.",
        "bad_result",
      );
    },
  };
}
