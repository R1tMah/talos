// No "use client": pure, so it's unit tested.

import type { ContactListItem } from "../../contacts/Contact";
import { followUpFrom, type ReminderRow } from "../../contacts/followUpFrom";
import { addDays } from "../../date";
import type { InterviewEvent } from "../../interviews/InterviewEvent";
import { isUpcomingEvent } from "../../interviews/isUpcomingEvent";
import { jobHref } from "../../jobHref";
import type { OpportunityV1 } from "../../opportunity/OpportunityV1";
import type { UpcomingItem } from "./UpcomingItem";

const KIND_ORDER: UpcomingItem["kind"][] = ["event", "next_action", "follow_up"];

/**
 * What's coming up across recruiting, soonest first: events still ahead (not canceled or held)
 * within `days`, and open next actions and contact follow-ups due by then, overdue ones included.
 * A reminder with no date isn't due, so it's left out. A null source is a tracker that's off or
 * unavailable. Ties go by time (date-only first), kind, title, then key, so the order never shifts.
 */
export function upcomingItems({ events, opportunities, reminders, contacts, now, today, days = 14 }: {
  events: readonly InterviewEvent[] | null;
  opportunities: readonly OpportunityV1[] | null;
  reminders: ReadonlyMap<string, ReminderRow>;
  contacts: readonly ContactListItem[] | null;
  now: Date;
  today: string;
  days?: number;
}): UpcomingItem[] {
  const last = addDays(today, days);
  const out: UpcomingItem[] = [];
  for (const e of events ?? []) {
    const day = e.date ?? e.startsAt?.slice(0, 10);
    if (!day || day > last || e.status !== "scheduled" || !isUpcomingEvent(e, now, today)) continue;
    out.push({
      key: `event:${e.callbackId}`, kind: "event", day, startsAt: e.startsAt, timeZone: e.timeZone, title: e.company,
      detail: e.roundLabel?.trim() || e.kind, href: `/tabs/callbacks/${e.callbackId}`,
    });
  }
  for (const o of opportunities ?? []) {
    const r = followUpFrom(o.nextActionReminderId, reminders);
    if (!r?.due || r.due > last) continue;
    const job = o.applicationId ? { kind: "application" as const, id: o.applicationId } : { kind: "reminder" as const, id: o.toApplyId! };
    out.push({
      key: `next:${o.id}`, kind: "next_action", day: r.due, startsAt: null, timeZone: null,
      title: [o.organization, o.role].filter(Boolean).join(" · "), detail: r.body, href: jobHref(job),
    });
  }
  for (const c of contacts ?? []) {
    const f = c.followUp;
    if (c.contact.archived || !f?.due || f.due > last) continue;
    out.push({
      key: `follow:${c.contact.id}`, kind: "follow_up", day: f.due, startsAt: null, timeZone: null,
      title: c.contact.name, detail: f.body, href: `/tabs/contacts/${c.contact.id}`,
    });
  }
  return out.sort((a, b) =>
    a.day.localeCompare(b.day)
    || (a.startsAt ? (b.startsAt ? Date.parse(a.startsAt) - Date.parse(b.startsAt) : 1) : b.startsAt ? -1 : 0)
    || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind)
    || a.title.localeCompare(b.title)
    || a.key.localeCompare(b.key));
}
