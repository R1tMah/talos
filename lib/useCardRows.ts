"use client";

import type { ReactNode } from "react";
import { FLAGS } from "@/lib/flags";
import { shownStatuses } from "./applicationStatuses";
import { dayBounds, dayRecord, daySummary, fmtChange, fmtRecord } from "./chess";
import { useChess } from "./chessData";
import { customJournalCard } from "./customJournalCard";
import { fmtDay, fmtNum, logicalToday, toISO, weekStart } from "./date";
import { useExperiences } from "./experiencesData";
import { useLongTermReminders } from "./generalReminders";
import { cardDef, type KeyedRow } from "./homeCards";
import { useHomeStats } from "./homeStats";
import { useJournals } from "./journalsData";
import { dueToday, useCurriculums } from "./learning/data";
import { useLiftsSummary } from "./liftoffData";
import { lastAnswer, useMockHistory } from "./mock/data";
import { overall } from "./mock/score";
import type { TabKey } from "./tabs";
import { useLettersSummary } from "./useLettersSummary";
import { useOwnerList } from "./useOwnerList";
import { fmtMinutes } from "./prep/fmtMinutes";
import { ACTIVE_STAGES } from "./recruiting/metrics/ACTIVE_STAGES";

/** What a card that only opens a screen says instead of a number. */
const about = (text: string): KeyedRow<ReactNode>[] => [{ key: "about", label: text, value: "" }];

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/**
 * Every Home card's rows, live, by card id (custom journals included), and the reads behind them.
 * Home builds its cards from these, and the group sheet's preview builds a group's card from them,
 * so the preview shows what Home will. `shown` says whether a tracker is on (owner-only and
 * archived ones aren't read); `chessKey` is the chess.com account, when there is one.
 */
export function useCardRows({ owner, shown, chessKey }: { owner: boolean | null; shown: (k: TabKey) => boolean; chessKey: string | undefined | null }) {
  // Every card reads Supabase through one round of queries (lib/homeStats.ts).
  const { data: stats, failed, fresh: statsFresh } = useHomeStats();
  const w = stats?.weight;
  const n = stats?.nutrition;
  const ap = stats?.applications;
  // Statuses in use, in the owner's order (Applications > Edit statuses), at most four rows on the card.
  const { list: statusList } = useOwnerList("status");
  const apStatuses = ap ? shownStatuses(statusList, Object.keys(ap.byStatus)).filter((s) => ap.byStatus[s]).slice(0, 4) : [];
  const pending = failed ? "Failed" : "–";
  const runs = stats?.runs;
  const liftoff = useLiftsSummary(weekStart(logicalToday()));
  const longTerm = useLongTermReminders(owner === true);
  // The next long-term reminder still waiting to show up on TALOS.
  const nextUp = longTerm.rows?.find((r) => !r.surfaced);
  const { rows: customJournalRows, failed: journalsFailed } = useJournals();
  const customJournals = (customJournalRows ?? []).filter((j) => j.dashboard_pinned !== false);
  const lettersRead = useLettersSummary();
  const letters = lettersRead === "failed" ? null : lettersRead;
  // Learning: lessons due today across curriculums, and the soonest one coming up.
  const learning = useCurriculums();
  const due = learning.rows ? dueToday(learning.rows) : [];
  // Recommendations: how many are still to try, and the most recent one done.
  const recs = useExperiences();
  const recPending = recs.rows ? recs.rows.filter((r) => r.status === "pending").length : 0;
  const recDone = recs.rows ? recs.rows.length - recPending : null;
  const recLatest = recs.rows?.find((r) => r.status === "completed");
  // Chess: today's W-L record (4 AM day), rapid and blitz ratings, and rapid's change today, live from chess.com.
  const chess = useChess(FLAGS.automaticRequests && shown("chess") ? chessKey : undefined, undefined, "home");
  const chessDay = dayBounds();
  const chessToday = chess.data ? fmtRecord(dayRecord(chess.data.games, chessDay.start, chessDay.end)) : null;
  const rapidChange = chess.data ? daySummary(chess.data.games, chessDay.start, chessDay.end).rapid.change : null;
  const nextLesson = learning.rows?.filter((r) => r.status === "active" && r.next?.date).sort((a, b) => a.next!.date!.localeCompare(b.next!.date!))[0];
  // Behavioral mocks are the owner's, so only the owner's Home reads them.
  const mocks = useMockHistory(owner === true && shown("behavioral"));
  // The latest mock with at least one graded answer.
  const graded = (mocks.rows ?? []).map((s) => ({ s, avg: overall(s.questions.map(lastAnswer).filter((a) => a != null).map((a) => a!.final)) })).find((x) => x.avg != null);

  const lastDay = (d: string | null | undefined) => (d ? fmtDay(d) : "–");
  const learningRows: KeyedRow<ReactNode>[] = [
          { key: "today", label: "Today", value: learning.rows ? due.length : learning.failed ? "Failed" : "–", unit: learning.rows ? plural(due.length, "lesson", "lessons") : undefined },
          { key: "next", label: "Next", value: nextLesson ? nextLesson.next!.title : "–" },
          { key: "active", label: "Active", value: learning.rows ? learning.rows.filter((r) => r.status === "active").length : "–" },
        ];
  const remindersRows: KeyedRow<ReactNode>[] = [
          { key: "count", label: "Reminders", value: longTerm.rows ? longTerm.rows.length : longTerm.failed ? "Failed" : "–" },
          { key: "next", label: "Next shows", value: nextUp ? fmtDay(nextUp.surface) : "–" },
        ];
  const lettersRows: KeyedRow<ReactNode>[] = [
          { key: "sealed", label: "Sealed", value: letters ? letters.sealed : lettersRead === "failed" ? "Failed" : "–" },
          { key: "next", label: "Next unlocks", value: letters?.next ? fmtDay(toISO(new Date(letters.next))) : "–" },
        ];
  const lettersOpenedRows: KeyedRow<ReactNode>[] = [
          { key: "opened", label: "Opened", value: letters ? letters.opened : lettersRead === "failed" ? "Failed" : "–" },
          { key: "last", label: "Last opened", value: letters?.lastOpened ? fmtDay(toISO(new Date(letters.lastOpened))) : "–" },
        ];
  const weightRows: KeyedRow<ReactNode>[] = [
          { key: "latest", label: "Latest", value: w ? (w.latest?.toFixed(1) ?? "–") : pending, unit: w?.latest != null ? "lb" : undefined },
          { key: "thisWeek", label: `This wk${w?.thisWeek ? `, ${w.thisWeek.n}d` : ""}`, value: w?.thisWeek?.avg.toFixed(1) ?? "–" },
          { key: "lastWeek", label: "Last wk", value: w?.lastWeek?.avg.toFixed(1) ?? "–" },
        ];
  const liftsRows: KeyedRow<ReactNode>[] = [
          { key: "week", label: "This wk", value: liftoff.data ? liftoff.data.week : liftoff.failed ? "Failed" : "–", unit: liftoff.data ? plural(liftoff.data.week, "workout", "workouts") : undefined },
          { key: "last", label: "Last", value: liftoff.data?.last ? fmtDay(liftoff.data.last.date) : "–" },
        ];
  const nutritionRows: KeyedRow<ReactNode>[] = [
          { key: "calories", label: "Today", value: n ? fmtNum(n.cal) : pending, unit: n ? "kcal" : undefined },
          { key: "protein", label: "Protein", value: n ? `${Number.isInteger(n.p) ? n.p : n.p.toFixed(1)} / ${n.pTarget} g` : "–" },
          { key: "target", label: "Target", value: n ? fmtNum(n.calTarget) : "–" },
        ];
  const mealsRows: KeyedRow<ReactNode>[] = [{ key: "count", label: "Saved meals", value: n ? n.meals : "–" }];
  const foodsRows: KeyedRow<ReactNode>[] = [{ key: "count", label: "Foods", value: n ? n.foods : "–" }];
  const runsRows: KeyedRow<ReactNode>[] = [
          { key: "miles", label: "This wk", value: runs ? runs.miles : pending, unit: runs ? "mi" : undefined },
          { key: "count", label: "Runs this wk", value: runs ? runs.week : "–" },
          { key: "last", label: "Last", value: runs?.last ? `${runs.last.miles} mi, ${fmtDay(runs.last.date)}` : "–" },
        ];
  const rc = stats?.recruiting;
  const count = (n: number | undefined, one: string, many: string, wait = "–") => ({ value: n ?? wait, unit: n != null ? plural(n, one, many) : undefined });
  const applicationsRows: KeyedRow<ReactNode>[] = [
          { key: "total", label: "Sent, all time", ...count(ap?.total, "application", "applications", pending) },
          { key: "appliedWeek", label: "Applied this wk", value: rc ? rc.applied.week : "–" },
          ...(ap ? apStatuses.map((st) => ({ key: "statuses", label: st, value: ap.byStatus[st] })) : []),
          { key: "applied30", label: "Applied, last 30 days", value: rc ? rc.applied.last30 : "–" },
          { key: "active", label: "Active opportunities", value: rc ? rc.active.total : "–" },
          ...(rc ? ACTIVE_STAGES.filter(([s]) => rc.active.byStage[s]).map(([s, word]) => ({ key: "stages", label: `Active, ${word}`, value: rc.active.byStage[s] })) : []),
          { key: "offers", label: "Offers now", value: rc ? rc.offersNow : "–" },
        ];
  const callbacksRows: KeyedRow<ReactNode>[] = [
          { key: "interviews", label: "Held, all time", ...count(rc?.held.allTime.interviews, "interview", "interviews", pending) },
          { key: "interviewsMonth", label: "Held this month", ...count(rc?.held.month.interviews, "interview", "interviews") },
          { key: "oas", label: "Taken, all time", ...count(rc?.held.allTime.assessments, "assessment", "assessments") },
          { key: "recruiter", label: "Held, all time", ...count(rc?.held.allTime.screens, "recruiter screen", "recruiter screens") },
          { key: "assessmentsMonth", label: "Taken this month", ...count(rc?.held.month.assessments, "assessment", "assessments") },
          { key: "canceledMonth", label: "Canceled this month", ...count(rc?.held.month.canceled, "event", "events") },
        ];
  // No preparation log on this database (9E not applied): the card stays one that only opens its screen.
  const prepRows: KeyedRow<ReactNode>[] = rc && !rc.prep ? [] : [
          { key: "week", label: "Logged this wk", ...count(rc?.prep?.week.entries, "prep entry", "prep entries", pending) },
          { key: "minutesWeek", label: "Prep time this wk", value: rc?.prep ? fmtMinutes(rc.prep.week.minutes) : "–" },
          { key: "month", label: "Logged this month", ...count(rc?.prep?.month.entries, "prep entry", "prep entries") },
        ];
  const leetcodeRows: KeyedRow<ReactNode>[] = [
          { key: "week", label: "This wk", value: stats ? stats.leetcode.week : pending, unit: stats ? plural(stats.leetcode.week, "problem", "problems") : undefined },
          { key: "days", label: "Days this wk", value: stats ? stats.leetcode.days : "–" },
          { key: "redo", label: "Redo queue", value: stats ? stats.leetcode.redo : "–" },
        ];
  const sysdesignRows: KeyedRow<ReactNode>[] = [
          { key: "mocks", label: "Mocks", value: stats ? stats.notes.sysdesign.n : pending },
          { key: "last", label: "Last", value: lastDay(stats?.notes.sysdesign.last) },
        ];
  const aiassistedRows: KeyedRow<ReactNode>[] = [
          { key: "mocks", label: "Mocks", value: stats ? stats.notes.aiassisted.n : pending },
          { key: "last", label: "Last", value: lastDay(stats?.notes.aiassisted.last) },
        ];
  const behavioralRows: KeyedRow<ReactNode>[] = [
          { key: "score", label: "Last score", value: mocks.rows ? (graded ? graded.avg! : "–") : mocks.failed ? "Failed" : "–", unit: graded ? "/10" : undefined },
          { key: "mocks", label: "Mocks", value: mocks.rows ? mocks.rows.length : "–" },
          { key: "last", label: "Last", value: mocks.rows?.[0] ? fmtDay(mocks.rows[0].created.slice(0, 10)) : "–" },
        ];
  const journalStatRows = (s: { n: number; week: number; last: string | null } | undefined, name: string): KeyedRow<ReactNode>[] => [
          { key: "count", label: `${name} entries`, value: stats ? (s?.n ?? 0) : pending },
          { key: "week", label: `${name} entries this week`, value: stats ? (s?.week ?? 0) : "–" },
          { key: "last", label: `Last ${name} entry`, value: lastDay(s?.last) },
        ];
  const personalRows = journalStatRows(stats?.notes.personal, cardDef("personal")!.title);
  const experiencesRows: KeyedRow<ReactNode>[] = [
          { key: "pending", label: "To try", value: recs.rows ? recPending : recs.failed ? "Failed" : "–" },
          { key: "latest", label: "Latest", value: recLatest?.title ?? "–" },
          { key: "done", label: "Done", value: recDone ?? "–" },
        ];
  const experiencesDoneRows: KeyedRow<ReactNode>[] = [
          { key: "done", label: "Done", value: recDone ?? (recs.failed ? "Failed" : "–") },
          { key: "latest", label: "Latest", value: recLatest?.title ?? "–" },
        ];
  const chessRows: KeyedRow<ReactNode>[] = [
          { key: "today", label: "Today", value: chessToday ?? (chess.failed ? "Failed" : "–") },
          { key: "rapid", label: "Rapid", value: chess.data?.stats.rapid.rating ?? "–" },
          { key: "blitz", label: "Blitz", value: chess.data?.stats.blitz.rating ?? "–" },
          { key: "rapidChange", label: "Rapid today", value: rapidChange != null ? fmtChange(rapidChange) : "–" },
        ];
  const portfolioRows = about("Projects on your site");
  const portfolioTimelineRows = about("Your timeline");
  const portfolioExperienceRows = about("Experience cards");

  /** A card's rows as its screen builds them, by card id. */
  const rowsByCard: Record<string, KeyedRow<ReactNode>[]> = {
    weight: weightRows, lifts: liftsRows, nutrition: nutritionRows, meals: mealsRows, foods: foodsRows, runs: runsRows,
    applications: applicationsRows, callbacks: callbacksRows, leetcode: leetcodeRows, sysdesign: sysdesignRows, aiassisted: aiassistedRows,
    behavioral: behavioralRows, prep: prepRows, contacts: [], resume: [], "journal-all": [], personal: personalRows,
    experiences: experiencesRows, "experiences-done": experiencesDoneRows, chess: chessRows, learning: learningRows, reminders: remindersRows,
    letters: lettersRows, "letters-opened": lettersOpenedRows, portfolio: portfolioRows, "portfolio-timeline": portfolioTimelineRows,
    "portfolio-experience": portfolioExperienceRows,
  };
  for (const j of customJournals) {
    rowsByCard[customJournalCard(j.id)] = journalStatRows(stats?.customNotes[j.id], j.name);
  }


  return {
    rowsByCard, stats, failed, statsFresh, pending, liftoff, longTerm, letters, lettersRead, learning, due,
    recs, recPending, recDone, chess, chessToday, mocks, graded, customJournals, customJournalRows, journalsFailed,
  };
}
