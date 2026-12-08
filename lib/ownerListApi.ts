"use client";

import { createClient } from "@/utils/supabase/client";
import type { Json } from "./database.types";
import { LIST_RPC, LIST_TABLE, type ListKind } from "./ownerLists";
import { announceWrite, dataChanged } from "./undo";

export type ListWrite =
  | { status: "saved"; name: string }
  | { status: "conflict"; name: string }
  | { status: "invalid" | "protected" | "unchanged" | "not_found" | "failed" };

const STATUSES = ["saved", "conflict", "invalid", "protected", "unchanged", "not_found"];

/**
 * After a write: Undo in the toast, and every open screen reloads (a rename moved rows).
 * `name` is the saved row's name, or the live one a conflict is with.
 */
function parse(kind: ListKind, res: { data: Json | null; error: unknown }): ListWrite {
  const out = res.data as { status?: string; row?: { name?: string }; existing?: { name?: string }; action_id?: string | null; action_ids?: string[] | null } | null;
  if (res.error || !out || !STATUSES.includes(out.status ?? "")) return { status: "failed" };
  if (out.status === "saved") {
    announceWrite(LIST_TABLE[kind], out as { row?: Json; action_id?: string | null; action_ids?: string[] | null });
    dataChanged();
    return { status: "saved", name: String(out.row?.name ?? "") };
  }
  if (out.status === "conflict") return { status: "conflict", name: String(out.existing?.name ?? "") };
  return { status: out.status as "invalid" | "protected" | "unchanged" | "not_found" };
}

/**
 * Writes to one of the owner's lists, through the database functions, which log actions rows
 * (so Undo works). Rename moves every row under the old name along, and one Undo takes it all
 * back; remove takes it out of the pickers, and rows under it keep it.
 */
export function ownerListApi(kind: ListKind) {
  // The four functions of each list take the same arguments; one list's names stand in for the generated types.
  const fn = (verb: "add" | "rename" | "remove" | "move") => `${verb}_${LIST_RPC[kind]}` as `${typeof verb}_spend_category`;
  return {
    add: async (name: string) => parse(kind, await createClient().rpc(fn("add") as "add_spend_category", { p_name: name })),
    rename: async (id: string, name: string) => parse(kind, await createClient().rpc(fn("rename") as "rename_spend_category", { p_id: id, p_name: name })),
    remove: async (id: string) => parse(kind, await createClient().rpc(fn("remove") as "remove_spend_category", { p_id: id })),
    move: async (id: string, by: -1 | 1) => parse(kind, await createClient().rpc(fn("move") as "move_spend_category", { p_id: id, p_by: by })),
  };
}
