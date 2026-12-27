// Shared contract for the TALOS MCP connector's tools (spec: tmp/builders/connector-spec.md).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/** The database client a tool runs with (server side only; the service key never reaches Claude). */
export type ConnectorDb = SupabaseClient<Database>;

/** Proof of a write: what was saved, where, for which logical day, and the action Undo uses. */
export interface Receipt {
  summary: string;
  table: string;
  row_id: string;
  logical_date: string | null;
  action_id: string | null;
  [extra: string]: unknown;
}

/** What a tool call returns. Code decides it; the model only relays it. */
export type ToolOutcome =
  | { status: "saved"; receipt: Receipt }
  | { status: "needs_input"; question: string; options?: string[] }
  | { status: "refused"; reason: string; code?: string }
  | { status: "ok"; data: Record<string, unknown> };

export interface ConnectorTool {
  name: string;
  title: string;
  description: string;
  annotations: { readOnlyHint: boolean; destructiveHint: boolean };
  /** JSON Schema for the arguments. */
  inputSchema: Record<string, unknown>;
  /**
   * Writes journal text. With private journals on, the owner's message isn't stamped on the
   * actions row (source_text), since it holds the entry readable.
   */
  writesJournal?: boolean;
  run(db: ConnectorDb, input: Record<string, unknown>, ctx: { now: Date }): Promise<ToolOutcome>;
}
