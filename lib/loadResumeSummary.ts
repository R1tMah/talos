import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import type { ResumeSummary } from "./ResumeSummary";

const latest = (rows: { updated_at: string }[]) => rows.reduce<string | null>((max, r) => (max === null || r.updated_at > max ? r.updated_at : max), null);

/**
 * The counts and dates behind the Resume page's rows: templates, bank entries and bullets, and
 * whether the prompt wording is the user's own. Only ids and dates are read, never resume text.
 * Each part fails on its own, so one bad read blanks one line, not the page.
 */
export async function loadResumeSummary(db: SupabaseClient<Database>): Promise<ResumeSummary> {
  const [t, e, b, s] = await Promise.all([
    db.from("resume_templates").select("updated_at").is("deleted_at", null),
    db.from("resume_entries").select("updated_at").is("deleted_at", null),
    db.from("resume_bullets").select("updated_at").is("deleted_at", null),
    db.from("settings").select("resume_prompt").eq("id", 1).maybeSingle(),
  ]);
  return {
    templates: t.error ? null : { count: t.data.length, updated: latest(t.data) },
    bank: e.error || b.error ? null : { entries: e.data.length, bullets: b.data.length, updated: latest([...e.data, ...b.data]) },
    prompt: s.error ? null : { custom: s.data?.resume_prompt != null },
  };
}
