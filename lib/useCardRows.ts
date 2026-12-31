"use client";

import type { ReactNode } from "react";
import { FLAGS } from "@/lib/flags";
import { dayBounds, dayRecord, daySummary, fmtChange, fmtRecord } from "./chess";
import { useChess } from "./chessData";
import { customJournalCard } from "./customJournalCard";
import { journalsTotal } from "./journalsTotal";
import { fmtDay, fmtNum, logicalToday, toISO, weekStart } from "./date";
import { useGithubCard } from "./github/useGithubCard";
import { useExperiences } from "./experiencesData";
import { useLongTermReminders } from "./generalReminders";
import { useRecurringReminders } from "./recurring/useRecurringReminders";
import type { KeyedRow } from "./homeCards";
import { useHomeStats } from "./homeStats";
import { useJournals } from "./journalsData";
import { dueToday, useCurriculums } from "./learning/data";
import { useLiftsSummary } from "./liftoffData";
import { lastAnswer, useMockHistory } from "./mock/data";
import { overall } from "./mock/score";
import type { TabKey } from "./tabs";
import { useLettersSummary } from "./useLettersSummary";
import { useOwnerList } from "./useOwnerList";
import { recruitingCardRows } from "./recruitingCardRows";
import { pluralWord } from "@/lib/pluralWord";

/** What a card that only opens a screen says instead of a number. */
const about = (text: string): KeyedRow<ReactNode>[] => [{ key: "about", label: text, value: "" }];

/**
 * Every Home card's rows, live, by card id (custom journals included), and the reads behind them.
 * Home builds its cards from these, and the group sheet's preview builds a group's card from them,
 * so the preview shows what Home will. `shown` says whether a tracker is on (owner-only and
 * archived ones aren't read); `chessKey` is the chess.com account, when there is one.
 */
export function useCardRows({ owner, shown, chessKey }: { owner: boolean | null; shown: (k: TabKey) => boolean; chessKey: string | undefined | null }) {
  // Every card reads Supabase through one round of queries (lib/homeStats.ts).
  const { data: stats, failed, fresh: statsFresh, reload: reloadStats, recruitingFailed } = useHomeStats();
  const w = stats?.weight;
  const n = stats?.nutrition;
  const { list: statusList } = useOwnerList("status");
  const pending = failed ? "Failed" : "–";
  // The recruiting read fails on its own (lib/homeStats.ts): only its cards say so.
  const recruitingPending = recruitingFailed ? "Failed" : pending;
  const recruiting = recruitingCardRows(stats, statusList, recruitingPending);
  const runs = stats?.runs;
  const liftoff = useLiftsSummary(weekStart(logicalToday()));
  const longTerm = useLongTermReminders(owner === true);
  const recurring = useRecurringReminders(owner === true);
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
  // The owner's commits, live from GitHub.
  const github = useGithubCard(owner === true && shown("github"));
  const nextLesson = learning.rows?.filter((r) => r.status === "active" && r.next?.date).sort((a, b) => a.next!.date!.localeCompare(b.next!.date!))[0];
  // Behavioral mocks are the owner's, so only the owner's Home reads them.
  const mocks = useMockHistory(owner === true && shown("behavioral"));
  // The latest mock with at least one graded answer.
  const graded = (mocks.rows ?? []).map((s) => ({ s, avg: overall(s.questions.map(lastAnswer).filter((a) => a != null).map((a) => a!.final)) })).find((x) => x.avg != null);

  const lastDay = (d: string | null | undefined) => (d ? fmtDay(d) : "–");
  const learningRows: KeyedRow<ReactNode>[] = [
          { key: "today", label: "Today", value: learning.rows ? due.length : learning.failed ? "Failed" : "–", unit: learning.rows ? pluralWord(due.length, "lesson", "lessons") : undefined },
          { key: "next", label: "Next", value: nextLesson ? nextLesson.next!.title : "–" },
          { key: "active", label: "Active", value: learning.rows ? learning.rows.filter((r) => r.status === "active").length : "–" },
        ];
  const remindersRows: KeyedRow<ReactNode>[] = [
          { key: "count", label: "Reminders", value: longTerm.rows ? longTerm.rows.length : longTerm.failed ? "Failed" : "–" },
          { key: "next", label: "Next shows", value: nextUp ? fmtDay(nextUp.surface) : "–" },
        ];
  // Soonest first (open_recurring_reminders' order).
  const recurringNext = recurring.rows?.[0];
  const recurringRows: KeyedRow<ReactNode>[] = [
          { key: "next", label: "Next", value: recurringNext ? fmtDay(recurringNext.next) : recurring.failed ? "Failed" : "–" },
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
          { key: "week", label: "This wk", value: liftoff.data ? liftoff.data.week : liftoff.failed ? "Failed" : "–", unit: liftoff.data ? pluralWord(liftoff.data.week, "workout", "workouts") : undefined },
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
  // Preparation's sections, each only while its tool is on (lib/prep/PREP_TOOL_CARDS.ts names the rows).
  // Every kind of mock this week in one line: the notes' counts, and Behavioral's rounds made since Monday.
  const thisWeek = weekStart(logicalToday());
  const behavioralWeek = shown("behavioral") ? (mocks.rows ? mocks.rows.filter((m) => logicalToday(new Date(m.created)) >= thisWeek).length : null) : 0;
  const mocksWeek = stats && behavioralWeek != null
    ? (shown("sysdesign") ? stats.notes.sysdesign.week : 0) + (shown("aiassisted") ? stats.notes.aiassisted.week : 0) + behavioralWeek
    : null;
  const prepToolRows: KeyedRow<ReactNode>[] = [
    ...(shown("leetcode") ? [
      { key: "leetcode.week", label: "LeetCode this wk", value: stats ? stats.leetcode.week : pending, unit: stats ? pluralWord(stats.leetcode.week, "problem", "problems") : undefined },
      { key: "leetcode.days", label: "LeetCode days this wk", value: stats ? stats.leetcode.days : "–" },
      { key: "leetcode.redo", label: "LeetCode redo queue", value: stats ? stats.leetcode.redo : "–" },
    ] : []),
    ...(shown("sysdesign") ? [
      { key: "sysdesign.mocks", label: "System design mocks", value: stats ? stats.notes.sysdesign.n : pending },
      { key: "sysdesign.last", label: "Last system design mock", value: lastDay(stats?.notes.sysdesign.last) },
      { key: "sysdesign.week", label: "System design mocks this wk", value: stats ? stats.notes.sysdesign.week : "–" },
    ] : []),
    ...(shown("aiassisted") ? [
      { key: "aiassisted.mocks", label: "AI-assisted mocks", value: stats ? stats.notes.aiassisted.n : pending },
      { key: "aiassisted.last", label: "Last AI-assisted mock", value: lastDay(stats?.notes.aiassisted.last) },
      { key: "aiassisted.week", label: "AI-assisted mocks this wk", value: stats ? stats.notes.aiassisted.week : "–" },
    ] : []),
    ...(shown("behavioral") ? [
      { key: "behavioral.score", label: "Last behavioral score", value: mocks.rows ? (graded ? graded.avg! : "–") : mocks.failed ? "Failed" : "–", unit: graded ? "/10" : undefined },
      { key: "behavioral.mocks", label: "Behavioral mocks", value: mocks.rows ? mocks.rows.length : "–" },
      { key: "behavioral.last", label: "Last behavioral mock", value: mocks.rows?.[0] ? fmtDay(mocks.rows[0].created.slice(0, 10)) : "–" },
    ] : []),
    ...(shown("sysdesign") || shown("aiassisted") || shown("behavioral")
      ? [{ key: "mocks.week", label: "Mocks this wk", value: mocksWeek ?? (mocks.failed ? "Failed" : "–") }]
      : []),
  ];
  const journalStatRows = (s: { n: number; week: number; last: string | null } | undefined, name: string): KeyedRow<ReactNode>[] => [
          { key: "count", label: `${name} entries`, value: stats ? (s?.n ?? 0) : pending },
          { key: "week", label: `${name} entries this week`, value: stats ? (s?.week ?? 0) : "–" },
          { key: "last", label: `Last ${name} entry`, value: lastDay(s?.last) },
        ];
  // The Journals card (id "personal", so saved orders and groups keep it where Personal was) counts every journal.
  const journals = stats && (customJournalRows || journalsFailed) ? journalsTotal(stats, owner, (customJournalRows ?? []).map((j) => j.id)) : null;
  const personalRows: KeyedRow<ReactNode>[] = [
          { key: "count", label: "Entries", value: journals ? journals.n : pending },
          { key: "week", label: "Entries this week", value: journals ? journals.week : "–" },
          { key: "last", label: "Last entry", value: lastDay(journals?.last) },
        ];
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
  const githubRows: KeyedRow<ReactNode>[] = [
          { key: "week", label: "This wk", value: github.week, unit: github.figures ? pluralWord(github.figures.week, "commit", "commits") : undefined },
          { key: "today", label: "Today", value: github.figures ? fmtNum(github.figures.today) : "–" },
          { key: "month", label: "This month", value: github.figures ? fmtNum(github.figures.month) : "–" },
        ];
  const portfolioRows = about("Projects on your site");
  const portfolioTimelineRows = about("Your timeline");
  const portfolioExperienceRows = about("Experience cards");

  /** A card's rows as its screen builds them, by card id. */
  const rowsByCard: Record<string, KeyedRow<ReactNode>[]> = {
    weight: weightRows, lifts: liftsRows, nutrition: nutritionRows, meals: mealsRows, foods: foodsRows, runs: runsRows,
    applications: recruiting.applications, callbacks: recruiting.callbacks,
    prep: [...(shown("prep") ? recruiting.prep : []), ...prepToolRows], contacts: [], resume: [], personal: personalRows,
    experiences: experiencesRows, "experiences-done": experiencesDoneRows, chess: chessRows, github: githubRows, learning: learningRows, reminders: remindersRows, recurring: recurringRows,
    letters: lettersRows, "letters-opened": lettersOpenedRows, portfolio: portfolioRows, "portfolio-timeline": portfolioTimelineRows,
    "portfolio-experience": portfolioExperienceRows,
  };
  for (const j of customJournals) {
    rowsByCard[customJournalCard(j.id)] = journalStatRows(stats?.customNotes[j.id], j.name);
  }


  return {
    rowsByCard, stats, failed, statsFresh, reloadStats, recruitingFailed, pending, recruitingPending, liftoff, longTerm, recurring, letters, lettersRead, learning, due,
    recs, recPending, recDone, chess, chessToday, github, mocks, graded, customJournals, customJournalRows, journalsFailed, journals,
  };
}
