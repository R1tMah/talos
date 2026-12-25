// No "use client": pure, so it's unit tested.

import type { ReactNode } from "react";
import { shownStatuses } from "./applicationStatuses";
import type { KeyedRow } from "./homeCards";
import type { HomeStats } from "./homeStats";
import type { ListRow } from "./ownerLists";
import { fmtMinutes } from "./prep/fmtMinutes";
import { ACTIVE_STAGES } from "./recruiting/metrics/ACTIVE_STAGES";

/**
 * The Applications, Callbacks and Preparation cards' rows, from one read of HomeStats, so a
 * number shown on two cards, or in a group, is the same number. A row's label says what it counts
 * and over when, since a group's card shows it without the card's name, and as a group's big
 * number it reads after the value ("5 interviews held, all time"); values stay bare numbers so
 * they don't wrap on a phone. `pending` is what a big
 * number says before the stats land ("–", or "Failed").
 */
export function recruitingCardRows(stats: Pick<HomeStats, "applications" | "recruiting"> | null | undefined, statusList: readonly ListRow[], pending: string) {
  const ap = stats?.applications;
  const rc = stats?.recruiting;
  // Statuses in use, in the user's order (Applications > Edit statuses), at most four rows on the card.
  const statuses = ap ? shownStatuses(statusList, Object.keys(ap.byStatus)).filter((s) => ap.byStatus[s]).slice(0, 4) : [];

  const n = (v: number | undefined, wait = "–") => v ?? wait;
  const applications: KeyedRow<ReactNode>[] = [
    { key: "total", label: "Applications sent, all time", value: n(ap?.total, pending) },
    { key: "appliedWeek", label: "Applied this wk", value: n(rc?.applied.week) },
    ...(ap ? statuses.map((st) => ({ key: "statuses", label: st, value: ap.byStatus[st] })) : []),
    { key: "applied30", label: "Applied, last 30 days", value: n(rc?.applied.last30) },
    { key: "active", label: "Active opportunities", value: n(rc?.active.total) },
    ...(rc ? ACTIVE_STAGES.filter(([s]) => rc.active.byStage[s]).map(([s, word]) => ({ key: "stages", label: `Active, ${word}`, value: rc.active.byStage[s] })) : []),
    { key: "offers", label: "Offers now", value: n(rc?.offersNow) },
  ];
  const callbacks: KeyedRow<ReactNode>[] = [
    { key: "interviews", label: "Interviews held, all time", value: n(rc?.held.allTime.interviews, pending) },
    { key: "interviewsMonth", label: "Interviews held this month", value: n(rc?.held.month.interviews) },
    { key: "oas", label: "Assessments taken, all time", value: n(rc?.held.allTime.assessments) },
    { key: "recruiter", label: "Recruiter screens, all time", value: n(rc?.held.allTime.screens) },
    { key: "assessmentsMonth", label: "Assessments this month", value: n(rc?.held.month.assessments) },
    { key: "canceledMonth", label: "Canceled this month", value: n(rc?.held.month.canceled) },
  ];
  // No preparation log on this database (9E not applied): the card stays one that only opens its screen.
  const prep: KeyedRow<ReactNode>[] = rc && !rc.prep ? [] : [
    { key: "week", label: "Prep entries this wk", value: n(rc?.prep?.week.entries, pending) },
    { key: "minutesWeek", label: "Prep time this wk", value: rc?.prep ? fmtMinutes(rc.prep.week.minutes) : "–" },
    { key: "month", label: "Prep entries this month", value: n(rc?.prep?.month.entries) },
  ];
  return { applications, callbacks, prep };
}
