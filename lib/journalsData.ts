"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import type { Json } from "./database.types";
import type { CustomJournal } from "./journals";
import { announceWrite, dataChanged, useDataChanged } from "./undo";

export type JournalWrite =
  | { status: "saved"; row: CustomJournal }
  | { status: "unchanged"; row: CustomJournal }
  | { status: "conflict" | "reserved" | "invalid"; detail: string }
  | { status: "not_found" | "failed" };

/** Live custom journals for the signed-in user, in position order. */
export function useJournals() {
  const [rows, setRows] = useState<CustomJournal[] | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    const { data, error } = await createClient()
      .from("journals")
      .select("id, name")
      .is("deleted_at", null)
      .order("position")
      .order("id");
    if (error) {
      setFailed(true);
      return;
    }
    setFailed(false);
    setRows(data);
  }, []);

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
  remove: async (id: string) => parse(await createClient().rpc("remove_journal", { p_id: id })),
};
