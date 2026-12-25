/**
 * One job, the way the app records it. `saved` (days from today) captures it on the to-apply
 * list first; `applied` applies (from that entry, when there is one). Each status in `history`
 * after the first is a separate logged change, so the job's history differs from where it is now.
 * Returns the record ids: `id` is what opportunity links take (the first record, as the
 * opportunity's id is).
 */
export async function addOpportunity(w, o) {
  const { org, role, link = null, description = null, saved = null, applied = null, history = [] } = o;
  let toApplyId = null;
  let app = null;
  if (saved !== null) {
    toApplyId = (await w.save("add_job", { p_company: org, p_position: role, p_url: link, p_jd: description, p_date: w.day(saved), p_applied: false, p_status: null })).row.id;
  }
  if (applied !== null) {
    app = toApplyId
      ? (await w.save("apply_application_reminder", { p_id: toApplyId, p_date: w.day(applied) })).row
      : (await w.save("add_job", { p_company: org, p_position: role, p_url: link, p_jd: description, p_date: w.day(applied), p_applied: true, p_status: history[0] ?? null })).row;
    for (const status of history.slice(1)) {
      app = (await w.save("update_application", {
        p_id: app.id, p_company: app.company, p_position: app.position, p_applied_date: app.applied_date, p_status: status, p_resume_name: app.resume_name,
      })).row;
    }
  }
  const id = toApplyId ?? app.id;
  if (o.location || o.employmentType) {
    await w.save("set_opportunity_details", { p_record_id: id, p_location: o.location ?? null, p_employment_type: o.employmentType ?? null });
  }
  if (o.note) await w.save("add_job_attachment", { p_application_id: app?.id ?? null, p_reminder_id: app ? null : toApplyId, p_kind: "note", p_text: o.note });
  return { id, org, applicationId: app?.id ?? null, toApplyId, status: app?.status ?? null };
}
