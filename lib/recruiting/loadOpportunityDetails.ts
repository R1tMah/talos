"use client";

import { createClient } from "@/utils/supabase/client";
import { isMissingDbObject } from "./isMissingDbObject";

/** An opportunity's location and employment type (contract §1), as the user typed them. */
export interface OpportunityDetails {
  location: string | null;
  employmentType: string | null;
}

/**
 * The details for any application or to-apply id (both resolve to the same opportunity).
 * "unavailable" when this database doesn't have opportunity_details yet
 * (20261223150000_opportunity_details), so screens hide the fields instead of failing.
 */
export async function loadOpportunityDetails(
  recordId: string,
): Promise<{ status: "ready"; details: OpportunityDetails } | { status: "unavailable" } | { status: "failed" }> {
  const { data, error } = await createClient().rpc("get_opportunity_details", { p_record_id: recordId });
  if (isMissingDbObject(error)) return { status: "unavailable" };
  const d = data as { location?: string | null; employment_type?: string | null } | null;
  if (error || !d) return { status: "failed" };
  return { status: "ready", details: { location: d.location ?? null, employmentType: d.employment_type ?? null } };
}
