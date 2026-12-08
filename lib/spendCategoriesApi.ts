"use client";

import { createClient } from "@/utils/supabase/client";
import type { Json } from "./database.types";
import { announceWrite, dataChanged } from "./undo";

export type CategoryWrite =
  | { status: "saved"; name: string }
  | { status: "conflict"; name: string }
  | { status: "invalid" | "protected" | "unchanged" | "not_found" | "failed" };

const STATUSES = ["saved", "conflict", "invalid", "protected", "unchanged", "not_found"];

/**
 * After a write: Undo in the toast, and every open screen reloads (a rename moved entries).
 * `name` is the saved category's name, or the live one a conflict is with.
 */
function parse(res: { data: Json | null; error: unknown }): CategoryWrite {
  const out = res.data as { status?: string; row?: { name?: string }; existing?: { name?: string }; action_id?: string | null; action_ids?: string[] | null } | null;
  if (res.error || !out || !STATUSES.includes(out.status ?? "")) return { status: "failed" };
  if (out.status === "saved") {
    announceWrite("spend_categories", out as { row?: Json; action_id?: string | null; action_ids?: string[] | null });
    dataChanged();
    return { status: "saved", name: String(out.row?.name ?? "") };
  }
  if (out.status === "conflict") return { status: "conflict", name: String(out.existing?.name ?? "") };
  return { status: out.status as "invalid" | "protected" | "unchanged" | "not_found" };
}

/** Writes go through the database functions, which log actions rows (so Undo works). */
export const spendCategoriesApi = {
  add: async (name: string) => parse(await createClient().rpc("add_spend_category", { p_name: name })),
  /** Moves every spending and saved spending under it along; one Undo takes it all back. */
  rename: async (id: string, name: string) => parse(await createClient().rpc("rename_spend_category", { p_id: id, p_name: name })),
  /** It leaves the pickers; entries under it keep it. */
  remove: async (id: string) => parse(await createClient().rpc("remove_spend_category", { p_id: id })),
  move: async (id: string, by: -1 | 1) => parse(await createClient().rpc("move_spend_category", { p_id: id, p_by: by })),
};
