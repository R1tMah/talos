import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "./database.types";
import type { BaseSelection } from "./resumeBank";

/**
 * saved: both writes went through; `actionIds` in the order written (add, then base).
 * partial: the copy was added but its base couldn't be set, so it holds the source's base.
 */
export type NewBaseResult =
  | { status: "saved"; templateId: string; actionIds: string[] }
  | { status: "partial"; templateId: string; actionIds: string[] }
  | { status: "invalid"; detail: string }
  | { status: "not_found" }
  | { status: "failed" };

type Out = { status?: string; detail?: string; action_id?: string | null; row?: { id?: string } } | null;

/**
 * Save as a new base: a copy of the current base's template (its LaTeX, sections and key rules:
 * add_resume_template gives it a key of its own) under `name`, then its base set from the draft.
 * Two logged writes; the current base is never touched.
 */
export async function saveAsNewBase(db: SupabaseClient<Database>, sourceId: string, name: string, base: BaseSelection, baseText: string): Promise<NewBaseResult> {
  const added = await db.rpc("add_resume_template", { p_source_id: sourceId, p_name: name.trim() });
  const a = added.data as Out;
  if (added.error || !a) return { status: "failed" };
  if (a.status === "invalid") return { status: "invalid", detail: a.detail ?? "Invalid" };
  if (a.status === "not_found") return { status: "not_found" };
  const id = a.row?.id;
  if (a.status !== "saved" || !id) return { status: "failed" };
  const first = a.action_id ? [a.action_id] : [];
  const set = await db.rpc("update_resume_template", {
    p_id: id,
    p_name: null,
    p_preamble_tex: null,
    p_header_tex: null,
    p_skills_open_tex: null,
    p_section_order: null,
    p_base_selection: base as unknown as Json,
    p_base_text: baseText,
  });
  const u = set.data as Out;
  if (set.error || !u || u.status !== "saved") return { status: "partial", templateId: id, actionIds: first };
  return { status: "saved", templateId: id, actionIds: u.action_id ? [...first, u.action_id] : first };
}
