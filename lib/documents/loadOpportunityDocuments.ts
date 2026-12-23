"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import type { Database } from "../database.types";
import { isMissingDbObject } from "../recruiting/isMissingDbObject";
import type { DocumentLoad } from "./DocumentLoad";
import type { OpportunityDocument } from "./LibraryDocument";
import { opportunityDocumentFrom } from "./opportunityDocumentFrom";

/**
 * The library versions linked to a job, oldest first, from any of its application or to-apply
 * ids (both resolve to the same opportunity, so applying changes nothing here). Empty for an id
 * that isn't the caller's.
 */
export async function loadOpportunityDocuments(recordId: string, db: SupabaseClient<Database> = createClient()): Promise<DocumentLoad<OpportunityDocument[]>> {
  const { data, error } = await db.rpc("list_opportunity_documents", { p_record_id: recordId });
  if (isMissingDbObject(error)) return { status: "unavailable" };
  if (error || !data) return { status: "failed", reason: "Couldn't read list_opportunity_documents." };
  return { status: "ready", data: data.map(opportunityDocumentFrom) };
}
