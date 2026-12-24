// No "use client": pure, so it's unit tested.

import type { Json } from "../database.types";
import { isMissingDbObject } from "../recruiting/isMissingDbObject";

export type ContactWriteSaved = {
  status: "saved";
  /** The row the function wrote: the contact, link or interaction (see the contract per function). */
  row: Json | null;
  /** set_contact_follow_up only: the reminder it made. */
  reminder: Json | null;
  /** The action to name in an Undo toast: the last one written. Null when nothing changed. */
  actionId: string | null;
  /** Every action written, in order. Undo them newest first. */
  actionIds: string[];
};

export type ContactWrite =
  | ContactWriteSaved
  /** link_contact_opportunity only: that contact is already linked to the job; `row` is the live link. Nothing written. */
  | { status: "already_linked"; row: Json | null }
  | { status: "not_found" }
  | { status: "invalid"; detail: string }
  | { status: "unavailable" }
  | { status: "failed" };

type Out = { status?: string; detail?: string; row?: Json; reminder?: Json; action_id?: string | null; action_ids?: string[] | null };

/** A contacts write function's jsonb as a result. */
export function parseContactWrite(res: { data: Json | null; error: { code?: string } | null }): ContactWrite {
  if (isMissingDbObject(res.error)) return { status: "unavailable" };
  const out = res.data as Out | null;
  if (res.error || !out || typeof out !== "object") return { status: "failed" };
  if (out.status === "not_found") return { status: "not_found" };
  if (out.status === "invalid") return { status: "invalid", detail: out.detail ?? "Invalid" };
  if (out.status === "already_linked") return { status: "already_linked", row: out.row ?? null };
  if (out.status !== "saved") return { status: "failed" };
  const actionId = out.action_id ?? null;
  return {
    status: "saved", row: out.row ?? null, reminder: out.reminder ?? null, actionId,
    actionIds: out.action_ids?.length ? out.action_ids : actionId ? [actionId] : [],
  };
}
