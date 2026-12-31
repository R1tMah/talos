import type { Db } from "./Db";
import type { RpcOut } from "./RpcOut";

// The write functions built on this (saveFoodItem, saveNote, saveWeight, saveApplication…) are
// shared by Chat and the Claude connector (lib/connector). Their `tool` is what the actions log
// records as the writer: "log_weight" for Chat, "mcp:log_weight" for the connector.

/** A write function's result, or null when the call failed. */
export async function rpc(db: Db, fn: string, args: Record<string, unknown>): Promise<RpcOut | null> {
  // Function names and args come from code, never the model; the generated types can't
  // express a dynamic name, so the call is typed loosely here.
  const { data, error } = await (db.rpc as unknown as (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>)(fn, args);
  return error ? null : (data as RpcOut);
}
