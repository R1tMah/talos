/**
 * Writes a plan through the app's own write functions, one at a time, as the user: each write
 * logs its own actions row, so Undo can take any of it back. A new round goes in with its
 * debrief in the same log_callback call, so a round never exists without it; then each note is
 * an update, in file order. A round naming an application (its file key, looked up in `appIds`)
 * is linked to that row with link_interview_event, as linking in the app does. log_callback
 * links a new round to the user's one live application at that company, which for a past
 * cycle is often this cycle's: a round naming none is unlinked the same way. Stops at the
 * first write that doesn't come back saved, and says how far it got: a re-run plans from
 * what's there and finishes the rest.
 *
 * `rpc(name, args)` returns the function's jsonb result, or throws.
 */
export async function applyCallbackImport(plan, rpc, log = () => {}, appIds = new Map()) {
  const saved = { rounds: 0, linked: 0, unlinked: 0, debriefs: 0, notes: 0 };
  const write = async (name, args, what) => {
    let out;
    try {
      out = await rpc(name, args);
    } catch (e) {
      throw Object.assign(new Error(`${what}: ${e.message}`), { saved });
    }
    if (out?.status !== "saved") throw Object.assign(new Error(`${what}: ${out?.status ?? "no answer"}`), { saved });
    return out;
  };
  for (const step of plan) {
    if (step.type !== "add" && step.type !== "finish") continue;
    const r = step.round;
    const label = `${r.company} ${r.kind} ${r.date}`;
    let id = step.id;
    let notes = step.notes;
    if (step.type === "add") {
      const out = await write("log_callback", {
        p_date: r.date, p_company: r.company, p_kind: r.kind, p_score: r.score, p_outcome: r.outcome,
        p_debrief: r.debrief === "" ? null : r.debrief,
      }, label);
      id = out.row.id;
      notes = r.notes;
      saved.rounds += 1;
      if (r.application) {
        const app = appIds.get(r.application);
        if (!app) throw Object.assign(new Error(`${label}: application ${r.application} isn't in the account`), { saved });
        await write("link_interview_event", { p_callback_id: id, p_record_id: app }, `${label}, linking`);
        saved.linked += 1;
      } else if (out.row.application_id != null) {
        await write("link_interview_event", { p_callback_id: id, p_record_id: null }, `${label}, unlinking`);
        saved.unlinked += 1;
      }
    } else {
      if (step.link) {
        await write("link_interview_event", { p_callback_id: id, p_record_id: appIds.get(r.application) }, `${label}, linking`);
        saved.linked += 1;
      }
      if (step.debrief !== null) {
        await write("set_debrief", { p_id: id, p_debrief: step.debrief }, `${label}, debrief`);
        saved.debriefs += 1;
      }
    }
    for (const [i, body] of notes.entries()) {
      await write("add_callback_update", { p_callback_id: id, p_body: body, p_parent_id: null }, `${label}, update ${i + 1}`);
      saved.notes += 1;
    }
    log(`${step.type === "add" ? "added   " : "finished"} ${label}${notes.length ? ` (+${notes.length} update${notes.length === 1 ? "" : "s"})` : ""}`);
  }
  return saved;
}
