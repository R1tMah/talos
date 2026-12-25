"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import type { Database } from "../database.types";
import type { OpportunityChoice } from "./OpportunityChoice";

/** Every live job, for linking a contact to one. Null when the read fails. */
export async function loadOpportunityChoices(db: SupabaseClient<Database> = createClient()): Promise<OpportunityChoice[] | null> {
  const { data, error } = await db.from("opportunities_v1").select("id, organization, role, stage, application_id, to_apply_id, captured_on");
  if (error || !data) return null;
  return data.flatMap((o) => {
    const recordId = o.application_id ?? o.to_apply_id;
    return o.id && recordId
      ? [{ opportunityId: o.id, recordId, organization: o.organization ?? "", role: o.role ?? "", stage: o.stage, capturedOn: o.captured_on }]
      : [];
  });
}
