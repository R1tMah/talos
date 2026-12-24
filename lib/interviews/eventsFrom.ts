// No "use client": pure, so it's unit tested.

import { eventKindStage } from "./eventKindStage";
import { eventStatusOf } from "./eventStatusOf";
import type { CallbackRow, EventChange, EventChangeKind, InterviewEvent, InterviewEventRow, EventChangeRow } from "./InterviewEvent";

const changeFrom = (r: EventChangeRow): EventChange => ({
  id: r.id,
  change: r.change as EventChangeKind,
  fromDate: r.from_date,
  fromStartsAt: r.from_starts_at,
  fromTimeZone: r.from_time_zone,
  toDate: r.to_date,
  toStartsAt: r.to_starts_at,
  toTimeZone: r.to_time_zone,
  note: r.note,
  createdAt: r.created_at,
});

/**
 * Live callbacks as events, in the order given. `events` and `changes` may include removed rows
 * (skipped). `opportunities` maps callback id → opportunity id, as interview_event_opportunities()
 * returns it (the link rule lives in SQL so merges resolve through opportunity_id()).
 */
export function eventsFrom(
  callbacks: readonly CallbackRow[],
  events: readonly InterviewEventRow[],
  changes: readonly EventChangeRow[],
  opportunities: readonly { callback_id: string; opportunity_id: string | null }[],
  today: string,
): InterviewEvent[] {
  const eventBy = new Map(events.filter((e) => !e.deleted_at).map((e) => [e.callback_id, e]));
  const oppBy = new Map(opportunities.map((o) => [o.callback_id, o.opportunity_id]));
  const historyBy = new Map<string, EventChange[]>();
  for (const c of changes) {
    if (c.deleted_at) continue;
    historyBy.set(c.callback_id, [...(historyBy.get(c.callback_id) ?? []), changeFrom(c)]);
  }
  return callbacks
    .filter((c) => !c.deleted_at)
    .map((c) => {
      const e = eventBy.get(c.id);
      return {
        callbackId: c.id,
        eventId: e?.id ?? null,
        company: c.company,
        kind: c.kind,
        stage: eventKindStage(c.kind),
        date: c.logical_date,
        startsAt: e?.starts_at ?? null,
        timeZone: e?.time_zone ?? null,
        durationMinutes: e?.duration_minutes ?? null,
        status: eventStatusOf(e?.status as InterviewEvent["status"] | undefined, c.logical_date, today),
        statusSaved: !!e,
        roundLabel: e?.round_label ?? null,
        meetingDetails: e?.meeting_details ?? null,
        contactDetails: e?.contact_details ?? null,
        prepNotes: e?.prep_notes ?? null,
        reminderId: e?.reminder_id ?? null,
        opportunityId: oppBy.get(c.id) ?? null,
        score: c.score,
        outcome: c.outcome,
        debrief: c.debrief ?? "",
        createdAt: c.created_at,
        history: (historyBy.get(c.id) ?? []).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      };
    });
}
