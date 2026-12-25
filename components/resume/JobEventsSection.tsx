"use client";

import Link from "next/link";
import { useState } from "react";
import { LoadFailed } from "@/components/LoadFailed";
import { ScheduleEventSheet } from "@/components/interviews/ScheduleEventSheet";
import { StatusPill } from "@/components/ui";
import { eventKindChoices } from "@/lib/interviews/eventKindChoices";
import { eventsOfOpportunity } from "@/lib/interviews/eventsOfOpportunity";
import { eventStatusWord } from "@/lib/interviews/eventStatusWord";
import { eventTimeDisplay } from "@/lib/interviews/eventTimeDisplay";
import { isUpcomingEvent } from "@/lib/interviews/isUpcomingEvent";
import { useInterviewEvents } from "@/lib/interviews/useInterviewEvents";
import { useJobOpportunityId } from "@/lib/interviews/useJobOpportunityId";
import type { JobTarget } from "@/lib/resumeData";
import e from "@/components/interviews/events.module.css";
import { LegacyJobEvents } from "./LegacyJobEvents";
import s from "./resume.module.css";

const SHOWN = 5;

/**
 * Interviews & events: this job's screens, assessments, interviews and follow-ups in the order
 * they happen, canceled ones marked where they were, with Schedule filled in for this job. For
 * saved and applied jobs alike: a saved job's events stay with it after applying. On a database
 * without events, an application shows its linked callbacks as it always did.
 */
export function JobEventsSection({ job }: { job: JobTarget }) {
  const ev = useInterviewEvents();
  const opportunityId = useJobOpportunityId(job.id);
  const [scheduling, setScheduling] = useState(false);

  if (ev.state.status === "unavailable") return job.kind === "application" ? <LegacyJobEvents applicationId={job.id} /> : null;
  if (ev.state.status === "loading" || opportunityId === undefined) return null;

  const failed = ev.state.status === "failed" || opportunityId === "failed";
  const events = ev.state.status === "ready" && typeof opportunityId === "string" ? eventsOfOpportunity(ev.state.events, opportunityId) : [];
  const now = new Date();

  return (
    <section className={`card pad ${s.section}`} aria-label="Interviews and events">
      <div className={s.head}>
        <span className="label">Interviews &amp; events</span>
        <span style={{ display: "flex", gap: "var(--s-2)" }}>
          {events.length > SHOWN && (
            <Link className="btn btn-ghost btn-sm" href="/tabs/callbacks">
              All {events.length}
            </Link>
          )}
          {!failed && (
            <button type="button" className="btn btn-sm" onClick={() => setScheduling(true)}>
              Schedule
            </button>
          )}
        </span>
      </div>
      {failed ? (
        <LoadFailed message="Couldn’t load the events." onRetry={ev.reload} />
      ) : !events.length ? (
        <p className="faint" style={{ margin: 0 }}>No events yet.</p>
      ) : (
        <ul className={e.list}>
          {events.slice(-SHOWN).map((x) => {
            const t = eventTimeDisplay(x, ev.zone);
            return (
              <li key={x.callbackId} className={x.status === "canceled" ? e.canceled : undefined}>
                <Link className={e.row} href={`/tabs/callbacks/${x.callbackId}`}>
                  <span className={e.rowMain}>
                    <span className="cell-main">{[x.kind, x.roundLabel].filter(Boolean).join(" · ")}</span>
                    <span className="cell-sub num" style={{ display: "block", whiteSpace: "normal" }}>
                      {[t.event ?? "No date", t.yours && `${t.yours} yours`, x.outcome].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <StatusPill status={eventStatusWord(x.status, isUpcomingEvent(x, now, ev.today))} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {scheduling && ev.state.status === "ready" && (
        <ScheduleEventSheet
          kinds={eventKindChoices(ev.state.events.map((x) => x.kind))}
          userZone={ev.zone}
          today={ev.today}
          canSchedule
          job={{ recordId: job.id, organization: job.company }}
          onClose={() => setScheduling(false)}
        />
      )}
    </section>
  );
}
