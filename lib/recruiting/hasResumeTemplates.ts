"use client";

import { createClient } from "@/utils/supabase/client";

/** Whether the user has a base resume to tailor from (Resume › Base). False when the read fails: tailoring is optional. */
export async function hasResumeTemplates(): Promise<boolean> {
  const { data, error } = await createClient().from("resume_templates").select("id").is("deleted_at", null).limit(1);
  return !error && !!data?.length;
}
