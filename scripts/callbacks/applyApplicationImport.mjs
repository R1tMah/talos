/**
 * Adds a plan's new applications one at a time through save_application, the app's own add,
 * as the user: RLS applies and each row gets its actions row for Undo. Returns how many were
 * saved and every file key's row id (those already there included), for linking callbacks.
 * Stops at the first write that doesn't come back saved; a re-run plans from what's there.
 *
 * Not import_applications: it refuses a call with two rows of the same company and position
 * (the sheet has real repeats), treats a row matching this cycle's application by company and
 * position as a duplicate to skip or overwrite, requires a position and has no resume_name.
 */
export async function applyApplicationImport({ steps, ids }, rpc, log = () => {}) {
  const out = new Map(ids);
  let saved = 0;
  for (const step of steps) {
    if (step.type !== "add") continue;
    const a = step.app;
    let res;
    try {
      res = await rpc("save_application", {
        p_company: a.company, p_position: a.position, p_applied_date: a.applied_date, p_status: a.status, p_resume_name: a.resume_name,
      });
    } catch (e) {
      throw Object.assign(new Error(`application ${a.key}: ${e.message}`), { saved: { applications: saved } });
    }
    if (res?.status !== "saved") throw Object.assign(new Error(`application ${a.key}: ${res?.status ?? "no answer"}`), { saved: { applications: saved } });
    out.set(a.key, res.row.id);
    saved += 1;
  }
  if (saved) log(`added ${saved} applications`);
  return { saved, ids: out };
}
