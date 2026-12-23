"use client";

import { useCallback, useEffect } from "react";
import { createClient } from "@/utils/supabase/client";
import type { Json } from "./database.types";
import type { CustomJournal } from "./journals";
import { lastKnown } from "./lastKnown";
import { announceWrite, dataChanged, revertAll, showToast, useDataChanged } from "./undo";
import { useLastKnownRead } from "./useLastKnownRead";

export type JournalWrite =
  | { status: "saved"; row: CustomJournal }
  | { status: "unchanged"; row: CustomJournal }
  | { status: "conflict" | "reserved" | "invalid"; detail: string }
  | { status: "not_found" | "failed" };

const store = lastKnown<CustomJournal[]>("talos.cache.journals", { version: 2 });

/** Live custom journals for the signed-in user, in position order, starting from the last known list (lib/lastKnown.ts). */
export function useJournals() {
  const { data: rows, failed, run } = useLastKnownRead(store);

  const reload = useCallback(async () => {
    await run(async () => {
      const { data, error } = await createClient()
        .from("journals")
        .select("id, name, icon, dashboard_pinned")
        .is("deleted_at", null)
        .order("position")
        .order("id");
      if (error) throw error;
      return data;
    });
  }, [run]);

  useDataChanged(reload);

  useEffect(() => {
    reload();
  }, [reload]);

  return { rows, failed, reload };
}

function parse(res: { data: Json | null; error: unknown }): JournalWrite {
  const out = res.data as { status?: string; row?: CustomJournal; detail?: string; action_id?: string | null } | null;
  if (res.error || !out) return { status: "failed" };
  if (out.status === "saved" && out.row) {
    announceWrite("journals", out as { row?: Json; action_id?: string | null });
    dataChanged();
    return { status: "saved", row: { id: out.row.id, name: out.row.name } };
  }
  if (out.status === "unchanged" && out.row) return { status: "unchanged", row: { id: out.row.id, name: out.row.name } };
  if (out.status === "conflict" || out.status === "reserved" || out.status === "invalid") {
    return { status: out.status, detail: out.detail ?? "Invalid journal name." };
  }
  if (out.status === "not_found") return { status: "not_found" };
  return { status: "failed" };
}

export const journalsApi = {
  add: async (name: string) => parse(await createClient().rpc("add_journal", { p_name: name })),
  rename: async (id: string, name: string) => parse(await createClient().rpc("rename_journal", { p_id: id, p_name: name })),
  updateCategory: async (id: string, patch: { p_icon?: string; p_pinned?: boolean; p_before?: string }) => {
    const { data, error } = await createClient().rpc("update_journal_category", { p_id: id, ...patch });
    const result = data as { status: string; action_id: string; action_ids: string[] } | null;
    if (error || !result || result.status !== "saved") return false;
    dataChanged();
    showToast({
      text: "Category updated",
      action: { label: "Undo", run: () => void revertAll(result.action_ids, result.action_id, "category update") },
    });
    return true;
  },
  refileAndRemove: async (id: string, destination: string) => {
    const builtIn = ["uncategorized", "personal", "journal", "content"].includes(destination);
    const { data, error } = await createClient().rpc("refile_deleted_journal", {
      p_id: id,
      p_kind: builtIn ? destination : "custom",
      ...(!builtIn && { p_journal_id: destination }),
    });
    const result = data as { status: string; action_id: string; action_ids: string[] } | null;
    if (error || !result || result.status !== "saved") return false;
    dataChanged();
    showToast({
      text: "Category deleted",
      action: { label: "Undo", run: () => void revertAll(result.action_ids, result.action_id, "category deletion") },
    });
    return true;
  },
  remove: async (id: string) => parse(await createClient().rpc("remove_journal", { p_id: id })),
};
