import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import type { ResumeOwner } from "./resumeData";
import { snapshotText } from "./snapshotText";

export interface SavedResumeText {
  id: string;
  created: string;
  text: string;
}

/**
 * The resumes saved for this job that Copy as prompt can use, newest first: each one's frozen
 * snapshot as plain text. A PDF-only row has no text to give and is left out. Null when the read
 * fails.
 */
export async function loadSavedResumeTexts(db: SupabaseClient<Database>, { kind, id }: ResumeOwner): Promise<SavedResumeText[] | null> {
  const { data, error } = await db.rpc("list_resume_files", {
    p_application_id: kind === "application" ? id : null,
    p_reminder_id: kind === "reminder" ? id : null,
  });
  if (error || !data) return null;
  return data.flatMap((r) => {
    const text = snapshotText(r.selection);
    return text === null ? [] : [{ id: r.id, created: r.created_at, text }];
  });
}
