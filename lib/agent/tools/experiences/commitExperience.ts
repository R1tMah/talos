import type { Commit } from "../Commit";
import type { Db } from "../Db";
import type { Resolved } from "../Resolved";
import { rpc } from "../rpc";

export async function commitExperience(r: Resolved, db: Db): Promise<Commit> {
  if (r.mode === "complete") {
    const out = await rpc(db, "complete_experience", { p_id: r.id, p_tool: "complete_experience" });
    if (out?.status === "not_found") return { status: "failed", detail: `"${r.title}" was already checked off.` };
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    return { status: "saved", label: `Done: ${String(out.row.title)} (${String(out.row.category)}). Add a note or rating in Recommendations.`, actionId: out.action_id ?? null };
  }
  if (typeof r.category !== "string" || !r.category) return { status: "failed", detail: "Pick a category." };
  const out = await rpc(db, "add_experience", {
    p_title: r.title, p_category: r.category, p_recommended_by: r.recommended_by, p_completed: r.completed === true, p_tool: "add_experience",
  });
  if (out?.status === "conflict") return { status: "failed", detail: `"${String(out.existing?.title ?? r.title)}" is already on your list.` };
  if (out?.status !== "saved" || !out.row) return { status: "failed" };
  const row = out.row;
  const by = row.recommended_by ? `, from ${String(row.recommended_by)}` : "";
  return { status: "saved", label: `${row.status === "completed" ? "Experience" : "To try"}: ${String(row.title)} (${String(row.category)}${by})`, actionId: out.action_id ?? null };
}
