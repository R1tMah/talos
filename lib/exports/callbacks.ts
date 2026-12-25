import { createClient } from "@/utils/supabase/client";
import { logicalToday } from "../date";
import { eventHistoryLines } from "../interviews/eventHistoryLines";
import { eventsFrom } from "../interviews/eventsFrom";
import { eventStatusWord } from "../interviews/eventStatusWord";
import { formatEventTime } from "../interviews/formatEventTime";
import { isUpcomingEvent } from "../interviews/isUpcomingEvent";
import { isMissingDbObject } from "../recruiting/isMissingDbObject";
import { defineExport } from "./defineExport";
import { rowsOrThrow } from "./rowsOrThrow";

const s = (v: unknown) => (v == null ? "" : String(v));

export const callbacks = defineExport({
  key: "callbacks", label: "Callbacks", group: "Recruiting", order: "newest first", archive: "callbacks",
  load: async () => {
    const db = createClient();
    const [cbs, events, changes] = await Promise.all([
      db.from("callbacks").select("*").is("deleted_at", null)
        .order("logical_date", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }),
      db.from("interview_events").select("*").is("deleted_at", null),
      db.from("interview_event_changes").select("*").is("deleted_at", null),
    ]);
    const rows = rowsOrThrow(cbs);
    // Before 9E's migration there are no event details: those columns stay blank.
    const missing = isMissingDbObject(events.error) || isMissingDbObject(changes.error);
    const today = logicalToday();
    const asEvents = missing ? [] : eventsFrom(rows, rowsOrThrow(events), rowsOrThrow(changes), [], today);
    const eventOf = new Map(asEvents.map((e) => [e.callbackId, e]));
    const now = new Date();
    return {
      table: {
        title: "Callbacks",
        columns: [
          { key: "date", label: "Date" }, { key: "starts", label: "Time" }, { key: "company", label: "Company" }, { key: "kind", label: "Type" },
          { key: "round", label: "Round" }, { key: "status", label: "Status" }, { key: "outcome", label: "Outcome" }, { key: "score", label: "Score" },
          { key: "meeting", label: "Where" }, { key: "contact", label: "Who" }, { key: "prep", label: "Prep notes" }, { key: "history", label: "History" },
          { key: "debrief", label: "Debrief" },
        ],
        rows: rows.map((r) => {
          const e = eventOf.get(r.id);
          return {
            date: s(r.logical_date),
            starts: e?.startsAt && e.timeZone ? formatEventTime(e.startsAt, e.timeZone) : "",
            company: r.company, kind: r.kind, round: s(e?.roundLabel),
            status: e ? eventStatusWord(e.status, isUpcomingEvent(e, now, today)) : "",
            outcome: s(r.outcome), score: s(r.score),
            meeting: s(e?.meetingDetails), contact: s(e?.contactDetails), prep: s(e?.prepNotes),
            history: (e ? eventHistoryLines(e.history) : []).map((l) => (l.note ? `${l.text} (${l.note})` : l.text)).join("; "),
            debrief: s(r.debrief),
          };
        }),
        body: "debrief",
      },
    };
  },
});
