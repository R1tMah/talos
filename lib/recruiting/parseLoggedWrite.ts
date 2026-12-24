// No "use client": pure, so it's unit tested.

import type { Json } from "../database.types";
import { isMissingDbObject } from "./isMissingDbObject";

export type LoggedWriteSaved = {
  status: "saved";
  /** The row the function wrote (see the contract per function). */
  row: Json | null;
  /** The whole jsonb the function returned, for the extra rows some return (callback, change, reminder, activity_type). */
  out: { [key: string]: Json | undefined };
  /** The action to name in an Undo toast: the last one written. Null when nothing changed. */
  actionId: string | null;
  /** Every action written, in order. Undo them newest first (announceLoggedWrite does). */
  actionIds: string[];
};

export type LoggedWrite =
  | LoggedWriteSaved
  | { status: "not_found" }
  | { status: "invalid"; detail: string }
  | { status: "conflict"; existing: Json | null }
  | { status: "unavailable" }
  | { status: "failed" };

/**
 * A 9E write function's jsonb as a result ({ status, row, action_id, action_ids }, contract
 * §3). "unavailable" when the function isn't on this database yet.
 */
export function parseLoggedWrite(res: { data: Json | null; error: { code?: string } | null }): LoggedWrite {
  if (isMissingDbObject(res.error)) return { status: "unavailable" };
  const out = res.data;
  if (res.error || !out || typeof out !== "object" || Array.isArray(out)) return { status: "failed" };
  if (out.status === "not_found") return { status: "not_found" };
  if (out.status === "invalid") return { status: "invalid", detail: typeof out.detail === "string" ? out.detail : "Invalid" };
  if (out.status === "conflict") return { status: "conflict", existing: out.existing ?? null };
  if (out.status !== "saved") return { status: "failed" };
  const actionId = typeof out.action_id === "string" ? out.action_id : null;
  const ids = Array.isArray(out.action_ids) ? out.action_ids.filter((x): x is string => typeof x === "string") : [];
  return { status: "saved", row: out.row ?? null, out, actionId, actionIds: ids.length ? ids : actionId ? [actionId] : [] };
}
