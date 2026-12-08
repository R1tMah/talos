"use client";

import { createClient } from "@/utils/supabase/client";
import { dataChanged } from "./undo";

/** Saves the window (set_spending_window). Not undoable, like the other settings. */
export async function saveSpendingWindow(since: string, days: number): Promise<{ status: "saved" | "unchanged" } | { status: "invalid"; detail: string } | { status: "failed" }> {
  const res = await createClient().rpc("set_spending_window", { p_since: since, p_days: days });
  const out = res.data as { status?: string; detail?: string } | null;
  if (res.error || !out) return { status: "failed" };
  if (out.status === "saved") {
    dataChanged();
    return { status: "saved" };
  }
  if (out.status === "unchanged") return { status: "unchanged" };
  if (out.status === "invalid") return { status: "invalid", detail: out.detail ?? "Invalid" };
  return { status: "failed" };
}
