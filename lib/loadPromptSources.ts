import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import type { BaseResume } from "./resumeData";
import { STARTER_PROMPT } from "./resume";

export interface PromptSources {
  prompt: string;
  /** The user saved wording of their own (else they follow the starter). */
  custom: boolean;
  bases: BaseResume[];
}

/**
 * The prompt wording and each base resume's plain text. These two reads are all Copy as prompt
 * takes from the account besides the job and its saved resumes: never journals, Seasons, chat or
 * any other tracker (tests/unit/promptSources.test.ts holds it to that). Null when a read fails.
 */
export async function loadPromptSources(db: SupabaseClient<Database>): Promise<PromptSources | null> {
  const [s, t] = await Promise.all([
    db.from("settings").select("resume_prompt").eq("id", 1).single(),
    db.from("resume_templates").select("id, name, base_text").is("deleted_at", null).order("created_at").order("name"),
  ]);
  if (s.error || t.error) return null;
  return {
    prompt: s.data.resume_prompt ?? STARTER_PROMPT,
    custom: s.data.resume_prompt != null,
    bases: t.data.map((r) => ({ id: r.id, name: r.name, text: r.base_text ?? "" })),
  };
}
