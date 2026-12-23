"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import type { Database } from "../database.types";
import type { JobName } from "./JobName";

/**
 * The jobs behind some opportunity ids, as they are now, from opportunities_v1 (live jobs only:
 * a removed job is absent). Null when the read fails. Used for a document's "Used for" lines.
 */
export async function loadJobNames(opportunityIds: readonly string[], db: SupabaseClient<Database> = createClient()): Promise<Map<string, JobName> | null> {
  const ids = [...new Set(opportunityIds)];
  if (!ids.length) return new Map();
  const { data, error } = await db.from("opportunities_v1").select("id, organization, role, application_id, to_apply_id").in("id", ids);
  if (error || !data) return null;
  return new Map(data.flatMap((r) => (r.id ? [[r.id, { organization: r.organization, role: r.role, applicationId: r.application_id, toApplyId: r.to_apply_id }] as const] : [])));
}
