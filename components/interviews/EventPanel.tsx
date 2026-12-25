"use client";

import Link from "next/link";
import { useState } from "react";
import { LoadFailed } from "@/components/LoadFailed";
import { StatusPill } from "@/components/ui";
import { fmtDay, toHM, toISO } from "@/lib/date";
import { eventActionsFor } from "@/lib/interviews/eventActionsFor";
import { eventHistoryLines } from "@/lib/interviews/eventHistoryLines";
import { eventStatusWord } from "@/lib/interviews/eventStatusWord";
import { eventTimeDisplay } from "@/lib/interviews/eventTimeDisplay";
import type { InterviewEvent } from "@/lib/interviews/InterviewEvent";
import { isUpcomingEvent } from "@/lib/interviews/isUpcomingEvent";
import { useEventReminder } from "@/lib/interviews/useEventReminder";
import { useOpportunityChoices } from "@/lib/interviews/useOpportunityChoices";
import { EventDetailsSheet } from "./EventDetailsSheet";
import { EventLinkSheet } from "./EventLinkSheet";
import { EventReminderSheet } from "./EventReminderSheet";
import { EventStatusSheet } from "./EventStatusSheet";
import { RescheduleSheet } from "./RescheduleSheet";
import s from "./events.module.css";

type Open = "details" | "reschedule" | "cancel" | "held" | "reminder" | "link" | null;

const madeAt = (iso: string) => {
  const d = new Date(iso);
  return `${fmtDay(toISO(d))}, ${toHM(d)}`;
};

/**
 * The event side of a callback: when it is (in its zone and the user's), its status, details,
 * reminder, job, the changes it allows, and its history, oldest first. Text shows as typed.
 */
export function EventPanel({ event, userZone, today }: { event: InterviewEvent; userZone: string | null; today: string }) {
  const [open, setOpen] = useState<Open>(null);
  const reminder = useEventReminder(event.reminderId);
  const choices = useOpportunityChoices();
  const job = event.opportunityId && Array.isArray(choices) ? choices.find((c) => c.id === event.opportunityId) : undefined;
  const upcoming = isUpcomingEvent(event, new Date(), today);
  const time = eventTimeDisplay(event, userZone);
  const actions = eventActionsFor(event);
  const history = eventHistoryLines(event.history);
  const close = () => setOpen(null);

  return (
    <section className={`card pad ${s.panel}`} aria-label="Event">
      <div className={s.when}>
        <div>
          <div className="cell-main num">{time.event ?? "No date"}</div>
          {time.yours && <div className="cell-sub num">{time.yours} your time</div>}
        </div>
        <StatusPill status={eventStatusWord(event.status, upcoming)} />
      </div>

      <dl className={s.facts}>
        {event.roundLabel && (<><dt>Round</dt><dd>{event.roundLabel}</dd></>)}
        {event.durationMinutes != null && (<><dt>Length</dt><dd className="num">{event.durationMinutes} min</dd></>)}
        {event.meetingDetails && (<><dt>Where</dt><dd className={s.verbatim}>{event.meetingDetails}</dd></>)}
        {event.contactDetails && (<><dt>Contact</dt><dd className={s.verbatim}>{event.contactDetails}</dd></>)}
        {event.prepNotes && (<><dt>Prep notes</dt><dd className={s.verbatim}>{event.prepNotes}</dd></>)}
        <dt>Reminder</dt>
        <dd>
          {reminder === "failed" ? <LoadFailed message="Couldn’t load the reminder." /> : reminder === undefined ? "…" : reminder ? (
            <>
              <span className={s.verbatim}>{reminder.body}</span>
              <span className="faint">{reminder.done ? " · done" : reminder.dueDate ? ` · ${fmtDay(reminder.dueDate)}` : ""}</span>
            </>
          ) : <span className="faint">None</span>}
        </dd>
        <dt>Job</dt>
        <dd>
          {!event.opportunityId ? <span className="faint">Not linked</span> : job ? <Link href={job.href}>{job.label}</Link> : choices === "failed" ? "Linked" : "…"}
        </dd>
      </dl>

      <div className={s.actions}>
        {actions.reschedule && <button type="button" className="btn btn-sm" onClick={() => setOpen("reschedule")}>{actions.reschedule}</button>}
        {actions.markHeld && <button type="button" className="btn btn-sm" onClick={() => setOpen("held")}>Mark held</button>}
        {actions.cancel && <button type="button" className="btn btn-sm" onClick={() => setOpen("cancel")}>Cancel</button>}
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen("details")}>Edit details</button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen("reminder")} disabled={reminder === undefined || reminder === "failed"}>
          {reminder ? "Change reminder" : "Add reminder"}
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen("link")}>{event.opportunityId ? "Change job" : "Link to a job"}</button>
      </div>

      {history.length > 0 && (
        <>
          <span className="label">History</span>
          <ol className={s.history}>
            {history.map((h) => (
              <li key={h.id}>
                <span className="num">{h.text}</span>
                <span className="faint num"> · {madeAt(h.at)}</span>
                {h.note && <div className={`muted ${s.verbatim}`}>{h.note}</div>}
              </li>
            ))}
          </ol>
        </>
      )}

      {open === "details" && <EventDetailsSheet event={event} onClose={close} />}
      {open === "reschedule" && <RescheduleSheet event={event} userZone={userZone} rebook={event.status === "canceled"} onClose={close} />}
      {(open === "cancel" || open === "held") && <EventStatusSheet event={event} to={open === "cancel" ? "canceled" : "completed"} onClose={close} />}
      {open === "reminder" && reminder !== undefined && reminder !== "failed" && <EventReminderSheet event={event} reminder={reminder} onClose={close} />}
      {open === "link" && <EventLinkSheet event={event} onClose={close} />}
    </section>
  );
}
