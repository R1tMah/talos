/**
 * An opportunity's interview events, one per round, each scheduled the way the Interviews screen
 * does it. A round in the past is marked completed (or `canceled`); one ahead stays scheduled.
 * `when` is days from today, `at` a wall-clock time in `zone` (the event's own time zone, which
 * may differ from the persona's). Returns the callback ids, in order.
 */
export async function addInterviewRounds(w, job, rounds) {
  const ids = [];
  for (const r of rounds) {
    const out = await w.save("schedule_interview_event", {
      p_company: null, p_kind: r.kind ?? "Interview", p_date: w.day(r.when), p_time: r.at ?? null, p_time_zone: r.at ? r.zone : null,
      p_duration_minutes: r.minutes ?? null, p_round_label: r.round ?? null, p_meeting_details: r.meeting ?? null,
      p_contact_details: r.contact ?? null, p_prep_notes: r.prep ?? null, p_record_id: job.id,
    });
    const callbackId = out.callback.id;
    const status = r.status ?? (r.when < 0 ? "completed" : null);
    if (status) await w.save("set_interview_event_status", { p_callback_id: callbackId, p_status: status, p_note: r.note ?? null });
    if (r.debrief) await w.save("set_debrief", { p_id: callbackId, p_debrief: r.debrief });
    ids.push(callbackId);
  }
  return ids;
}
