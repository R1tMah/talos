"use client";

import { createClient } from "@/utils/supabase/client";
import type { Json } from "../database.types";
import { isMissingDbObject } from "./isMissingDbObject";
import type { OpportunityDetails } from "./loadOpportunityDetails";

export type DetailsWrite =
  | { status: "saved"; row: Json | null; actionId: string | null }
  | { status: "unavailable" }
  | { status: "invalid"; detail: string }
  | { status: "not_found" }
  | { status: "failed" };

/**
 * Sets an opportunity's location and employment type from any of its record ids (blank clears).
 * Doesn't announce: the caller puts the action into its own Undo toast.
 */
export async function saveOpportunityDetails(recordId: string, d: OpportunityDetails): Promise<DetailsWrite> {
  const { data, error } = await createClient().rpc("set_opportunity_details", {
    p_record_id: recordId, p_location: d.location ?? "", p_employment_type: d.employmentType ?? "",
  });
  if (isMissingDbObject(error)) return { status: "unavailable" };
  const out = data as { status?: string; row?: Json | null; action_id?: string | null; detail?: string } | null;
  if (error || !out) return { status: "failed" };
  if (out.status === "saved") return { status: "saved", row: out.row ?? null, actionId: out.action_id ?? null };
  if (out.status === "invalid") return { status: "invalid", detail: out.detail ?? "Invalid" };
  if (out.status === "not_found") return { status: "not_found" };
  return { status: "failed" };
}
