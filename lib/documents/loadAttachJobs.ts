"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import type { Database } from "../database.types";
import type { AttachJob } from "./AttachJob";
import { attachJobsFrom } from "./attachJobsFrom";
import type { DocumentKind } from "./LibraryDocument";

/** Every live job, for linking one version to several. Null when a read fails. */
export async function loadAttachJobs(versionId: string, kind: DocumentKind, db: SupabaseClient<Database> = createClient()): Promise<AttachJob[] | null> {
  const [jobs, links] = await Promise.all([
    db.from("opportunities_v1").select("id, organization, role, stage, application_id, to_apply_id, captured_on"),
    db.from("opportunity_documents").select("opportunity_id, version_id, document_name").eq("document_kind", kind).is("deleted_at", null).order("created_at"),
  ]);
  if (jobs.error || !jobs.data || links.error || !links.data) return null;
  return attachJobsFrom(jobs.data, links.data, versionId);
}
