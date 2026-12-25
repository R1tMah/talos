// No "use client": pure, so it's unit tested.

import type { ReactNode } from "react";
import { shownStatuses } from "./applicationStatuses";
import type { KeyedRow } from "./homeCards";
import type { HomeStats } from "./homeStats";
import type { ListRow } from "./ownerLists";
import { fmtMinutes } from "./prep/fmtMinutes";
import { ACTIVE_STAGES } from "./recruiting/metrics/ACTIVE_STAGES";

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/**
 * The Applications, Callbacks and Preparation cards' rows, from one read of HomeStats, so a
 * number shown on two cards, or in a group, is the same number. A row's label says what it counts
 * and over when, since a group's card shows it without the card's name. `pending` is what a big
 * number says before the stats land ("–", or "Failed").
 */
export function recruitingCardRows(stats: Pick<HomeStats, "applications" | "recruiting"> | null | undefined, statusList: readonly ListRow[], pending: string) {
  const ap = stats?.applications;
  const rc = stats?.recruiting;
  const count = (n: number | undefined, one: string, many: string, wait = "–") => ({ value: n ?? wait, unit: n != null ? plural(n, one, many) : undefined });
  // Statuses in use, in the user's order (Applications > Edit statuses), at most four rows on the card.
  const statuses = ap ? shownStatuses(statusList, Object.keys(ap.byStatus)).filter((s) => ap.byStatus[s]).slice(0, 4) : [];

  const applications: KeyedRow<ReactNode>[] = [
    { key: "total", label: "Sent, all time", ...count(ap?.total, "application", "applications", pending) },
    { key: "appliedWeek", label: "Applied this wk", value: rc ? rc.applied.week : "–" },
    ...(ap ? statuses.map((st) => ({ key: "statuses", label: st, value: ap.byStatus[st] })) : []),
    { key: "applied30", label: "Applied, last 30 days", value: rc ? rc.applied.last30 : "–" },
    { key: "active", label: "Active opportunities", value: rc ? rc.active.total : "–" },
    ...(rc ? ACTIVE_STAGES.filter(([s]) => rc.active.byStage[s]).map(([s, word]) => ({ key: "stages", label: `Active, ${word}`, value: rc.active.byStage[s] })) : []),
    { key: "offers", label: "Offers now", value: rc ? rc.offersNow : "–" },
  ];
  const callbacks: KeyedRow<ReactNode>[] = [
    { key: "interviews", label: "Held, all time", ...count(rc?.held.allTime.interviews, "interview", "interviews", pending) },
    { key: "interviewsMonth", label: "Held this month", ...count(rc?.held.month.interviews, "interview", "interviews") },
    { key: "oas", label: "Taken, all time", ...count(rc?.held.allTime.assessments, "assessment", "assessments") },
    { key: "recruiter", label: "Held, all time", ...count(rc?.held.allTime.screens, "recruiter screen", "recruiter screens") },
    { key: "assessmentsMonth", label: "Taken this month", ...count(rc?.held.month.assessments, "assessment", "assessments") },
    { key: "canceledMonth", label: "Canceled this month", ...count(rc?.held.month.canceled, "event", "events") },
  ];
  // No preparation log on this database (9E not applied): the card stays one that only opens its screen.
  const prep: KeyedRow<ReactNode>[] = rc && !rc.prep ? [] : [
    { key: "week", label: "Logged this wk", ...count(rc?.prep?.week.entries, "prep entry", "prep entries", pending) },
    { key: "minutesWeek", label: "Prep time this wk", value: rc?.prep ? fmtMinutes(rc.prep.week.minutes) : "–" },
    { key: "month", label: "Logged this month", ...count(rc?.prep?.month.entries, "prep entry", "prep entries") },
  ];
  return { applications, callbacks, prep };
}
