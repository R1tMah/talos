"use client";

import { createClient } from "@/utils/supabase/client";
import type { Json } from "../database.types";
import type { StageOption } from "./STAGE_OPTIONS";
import { announceWrite, dataChanged } from "../undo";

/**
 * Sets one status's stage through set_application_status_stage, which logs the action, so the
 * toast's Undo puts the previous choice back. Keyed by status id, so a rename keeps it.
 */
export async function setStatusStage(statusId: string, option: StageOption): Promise<"saved" | "not_found" | "failed"> {
  const { data, error } = await createClient().rpc("set_application_status_stage", {
    p_status_id: statusId,
    p_stage: option.stage,
    ...(option.closureReason ? { p_closure_reason: option.closureReason } : {}),
  });
  const out = data as { status?: string; row?: Json; action_id?: string | null } | null;
  if (error || !out) return "failed";
  if (out.status === "not_found") return "not_found";
  if (out.status !== "saved") return "failed";
  announceWrite("application_status_stages", out);
  dataChanged();
  return "saved";
}
