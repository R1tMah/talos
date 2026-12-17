"use client";

import { DashboardLayout } from "@/components/DashboardLayout";
import { FLAGS } from "@/lib/flags";
import Link from "next/link";
import { isValidElement, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { createClient } from "@/utils/supabase/client";
import { ApplyReminders } from "@/components/ApplyReminders";
import { Reminders } from "@/components/Reminders";
import { CurrentSeason } from "@/components/CurrentSeason";
import { SeasonBanner } from "@/components/SeasonBanner";
import { IconChat, IconChevron } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { StatCard } from "@/components/StatCard";
import { ScreenHeader } from "@/components/ui";
import { fmtDay, fmtNum, logicalToday, toISO, weekStart } from "@/lib/date";
import { shownStatuses } from "@/lib/applicationStatuses";
import { useOwnerList } from "@/lib/useOwnerList";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { useLongTermReminders } from "@/lib/generalReminders";
import { useHomeStats } from "@/lib/homeStats";
import { useJournals } from "@/lib/journalsData";
import { cardDef, inheritLegacyPicks, pickKeyedRows, pickRows, rowValue, type KeyedRow } from "@/lib/homeCards";
import { useHomeCards } from "@/lib/homeCardsData";
import { useDashboardDraft } from "@/lib/useDashboardDraft";
import { useLiftsSummary } from "@/lib/liftoffData";
import { dueToday, useCurriculums } from "@/lib/learning/data";
import { useExperiences } from "@/lib/experiencesData";
import { GroupIcon } from "@/components/GroupIcon";
import { groupCardId } from "@/lib/groupCardId";
import { groupStats } from "@/lib/groupStats";
import { JOURNAL_ROWS } from "@/lib/journalRows";
import { useTrackerGroupList } from "@/lib/useTrackerGroupList";
import { customJournalCard } from "@/lib/customJournalCard";
import { groupableCard, type TrackerCard } from "@/lib/groupableCards";
import { groupCardShown } from "@/lib/groupCardShown";
import { cardAvailable } from "@/lib/cardAvailable";
import { lastAnswer, useMockHistory } from "@/lib/mock/data";
import { overall } from "@/lib/mock/score";
import { OWNER_ONLY_TABS } from "@/lib/ownerOnlyTabs";
import { ARCHIVABLE, type TabKey } from "@/lib/tabs";
import { tabShown } from "@/lib/tabShown";
import { useIsOwner } from "@/lib/useIsOwner";
import { dayBounds, dayRecord, daySummary, fmtChange, fmtRecord } from "@/lib/chess";
import { useChess } from "@/lib/chessData";
import { shownUnlessOff } from "@/lib/features/shownUnlessOff";
import { useFeatures } from "@/lib/features/useFeatures";
import { useArrival } from "@/lib/onboarding/useArrival";
import { seasonBannerShown } from "@/lib/onboarding/seasonBannerShown";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";
import { useDataChanged } from "@/lib/undo";

/** Future letters: how many are sealed and when the next unlocks, and how many are open and when the latest did (dates only, never text). */
function useLettersSummary() {
  const [v, setV] = useState<{ sealed: number; next: string | null; opened: number; lastOpened: string | null } | "failed" | null>(null);
  useEffect(() => {
    createClient().from("future_letters").select("deliver_at, opened_at").order("deliver_at")
      .then(({ data, error }) => {
        if (error) return setV("failed");
        const sealed = data.filter((l) => !l.opened_at);
        const opened = data.map((l) => l.opened_at).filter((d): d is string => !!d).sort();
        setV({ sealed: sealed.length, next: sealed[0]?.deliver_at ?? null, opened: opened.length, lastOpened: opened.at(-1) ?? null });
      });
  }, []);
  return v;
}

function useSeasonSummary() {
  const [v, setV] = useState<{ current: { name: string; starts_on: string | null; ends_on: string | null } | null; count: number } | "failed" | null>(null);
  const reload = useCallback(() => {
    createClient().from("seasons").select("name, starts_on, ends_on", { count: "exact" }).is("deleted_at", null).order("position", { ascending: false }).limit(1)
      .then(({ data, count, error }) => setV(error ? "failed" : { current: data[0] ?? null, count: count ?? data.length }));
  }, []);
  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);
  return v;
}

/** What a card that only opens a screen says under "Open". */
const about = (text: string): KeyedRow<ReactNode>[] => [{ key: "about", label: text, value: "" }];

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export default function TabsPage() {
  // Every card reads Supabase through one round of queries (lib/homeStats.ts).
  const { data: stats, failed } = useHomeStats();
  const arrived = useArrival();
  const w = stats?.weight;
  const n = stats?.nutrition;
  const ap = stats?.applications;
  // Statuses in use, in the owner's order (Applications > Edit statuses), at most four rows on the card.
  const { list: statusList } = useOwnerList("status");
  const apStatuses = ap ? shownStatuses(statusList, Object.keys(ap.byStatus)).filter((s) => ap.byStatus[s]).slice(0, 4) : [];
  const pending = failed ? "Failed" : "–";
  const cbs = stats?.callbacks;
  const runs = stats?.runs;
  // Archived tabs drop off the grid and sit in the accordion at the bottom.
  const { archived, chessKey, failed: archivedFailed, reload: reloadArchived } = useArchivedTabs();
  // Which rows each card shows (Settings > Dashboard cards); defaults until it loads. Picks made on the old Recruiting card carry over.
  const { config: savedCards, replace: replaceCards } = useHomeCards();
  const { groups, failed: groupsFailed, reload: reloadGroups } = useTrackerGroupList();
  const liftoff = useLiftsSummary(weekStart(logicalToday()));
  const seasonsRead = useSeasonSummary();
  const seasons = seasonsRead === "failed" ? null : seasonsRead;
  const { state: onboarding, refresh: refreshOnboarding } = useOnboardingState();
  useEffect(() => {
    refreshOnboarding().catch(() => {});
  }, [refreshOnboarding]);
  const showSeasonBanner = seasonBannerShown({
    onboarding,
    seasonsCount: seasons ? seasons.count : null,
    archived,
  });
  const owner = useIsOwner();
  const longTerm = useLongTermReminders(owner === true);
  // The next long-term reminder still waiting to show up on TALOS.
  const nextUp = longTerm.rows?.find((r) => !r.surfaced);
  const features = useFeatures();
  const shown = (k: TabKey) => !!archived && tabShown(k, archived, owner);

  const { rows: customJournalRows, failed: journalsFailed } = useJournals();
  const customJournals = customJournalRows ?? [];
  const customJournalIds = useMemo(() => (customJournalRows ?? []).map((j) => j.id), [customJournalRows]);
  // While editing, Home shows the edit's draft: its groups, archive and stat picks, not the saved ones.
  const dash = useDashboardDraft({ groups, reloadGroups, archived, reloadArchived, homeCards: savedCards, replaceHomeCards: replaceCards, customJournalIds });
  const viewArchived = useMemo(() => (dash.view ? new Set(dash.view.archived) : archived), [dash.view, archived]);
  const viewHomeCards = dash.view?.homeCards ?? savedCards;
  const cards = useMemo(() => inheritLegacyPicks(viewHomeCards), [viewHomeCards]);
  const viewGroups = dash.view?.groups ?? groups;
  // Whether a card is on Home: the account has it and its tracker isn't archived.
  const cardShown = (id: string) => !!viewArchived && groupCardShown(id, viewArchived, owner, features);
  // Talos Improvements lives in Settings, so it isn't listed here even when archived; nor is another
  // owner-only tab for anyone else, who can't unarchive it.
  const archivableTab = (key: string) => (key !== "talos" && (owner || !OWNER_ONLY_TABS.includes(key as TabKey)) ? ARCHIVABLE.find((t) => t.key === key) : undefined);
  const archivedTabs = ARCHIVABLE.filter((t) => viewArchived?.has(t.key) && archivableTab(t.key));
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
  const chess = useChess(FLAGS.automaticRequests && shown("chess") ? chessKey : undefined);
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
  const applicationsRows: KeyedRow<ReactNode>[] = [
          { key: "total", label: "Applications", value: ap ? ap.total : pending },
          ...(ap ? apStatuses.map((st) => ({ key: "statuses", label: st, value: ap.byStatus[st] })) : []),
        ];
  const callbacksRows: KeyedRow<ReactNode>[] = [
          { key: "interviews", label: "Interviews", value: cbs ? (cbs.Interview ?? 0) : pending },
          { key: "oas", label: "OAs", value: cbs ? (cbs.OA ?? 0) : "–" },
          { key: "recruiter", label: "Recruiter", value: cbs ? (cbs.Recruiter ?? 0) : "–" },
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
  /** A journal's rows (Personal, Work, Content, custom ones): lib/journalRows.ts. */
  const journalStatRows = (s: { n: number; week: number; last: string | null } | undefined): KeyedRow<ReactNode>[] => [
          { key: "count", label: "Entries", value: stats ? (s?.n ?? 0) : pending },
          { key: "week", label: "This wk", value: stats ? (s?.week ?? 0) : "–" },
          { key: "last", label: "Last entry", value: lastDay(s?.last) },
        ];
  const personalRows = journalStatRows(stats?.notes.personal);
  const journalRows = journalStatRows(stats?.notes.journal);
  const contentRows = journalStatRows(stats?.notes.content);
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
  const resumeBaseRows = about("Your base resume");
  const resumeBankRows = about("Entries and bullets");
  const resumeTemplatesRows = about("LaTeX templates");
  const resumeFilesRows = about("Prompt wording and files");
  const portfolioRows = about("Projects on your site");
  const portfolioTimelineRows = about("Your timeline");
  const portfolioExperienceRows = about("Experience cards");

  /** A card's rows as its screen builds them, by card id. */
  const rowsByCard: Record<string, KeyedRow<ReactNode>[]> = {
    weight: weightRows, lifts: liftsRows, nutrition: nutritionRows, meals: mealsRows, foods: foodsRows, runs: runsRows,
    applications: applicationsRows, callbacks: callbacksRows, leetcode: leetcodeRows, sysdesign: sysdesignRows, aiassisted: aiassistedRows,
    behavioral: behavioralRows, "resume-base": resumeBaseRows, "resume-bank": resumeBankRows, "resume-templates": resumeTemplatesRows,
    "resume-files": resumeFilesRows, personal: personalRows, journal: journalRows, content: contentRows,
    experiences: experiencesRows, "experiences-done": experiencesDoneRows, chess: chessRows, learning: learningRows, reminders: remindersRows,
    letters: lettersRows, "letters-opened": lettersOpenedRows, portfolio: portfolioRows, "portfolio-timeline": portfolioTimelineRows,
    "portfolio-experience": portfolioExperienceRows,
  };
  for (const j of customJournals) {
    rowsByCard[customJournalCard(j.id)] = journalStatRows(stats?.customNotes[j.id]);
  }

  /** One card of the fixed list: its title, icon and address come from lib/groupableCards.ts, the rest from this screen's numbers. */
  const card = (id: string, value: ReactNode, extra: { unit?: string; accent?: boolean; title?: string } = {}) => {
    const def = groupableCard(id) as TrackerCard;
    return (
      <StatCard key={id}
        title={extra.title ?? def.title}
        icon={<GroupIcon name={def.icon} />}
        href={def.href}
        value={value}
        unit={extra.unit}
        accent={extra.accent}
        rows={cardDef(id) ? pickRows(id, cards, rowsByCard[id]) : rowsByCard[id].map((r) => ({ label: r.label, value: rowValue(r) }))}
      />
    );
  };
  const notes = (key: "personal" | "journal" | "content") => stats ? stats.notes[key].n : pending;
  const noteUnit = (count: number | string) => (typeof count === "number" ? plural(count, "entry", "entries") : undefined);
  const mockUnit = (count: number | string) => (typeof count === "number" ? plural(count, "mock", "mocks") : undefined);

  const occasionalCards = [
    cardShown("learning") && card("learning", learning.rows ? due.length : learning.failed ? "Failed" : "–", {
      unit: learning.rows ? plural(due.length, "lesson today", "lessons today") : undefined,
    }),
    cardShown("reminders") && card("reminders", longTerm.rows ? longTerm.rows.length : longTerm.failed ? "Failed" : "–", {
      unit: longTerm.rows ? plural(longTerm.rows.length, "reminder", "reminders") : undefined,
    }),
    card("letters", letters ? letters.sealed : lettersRead === "failed" ? "Failed" : "–", { unit: letters ? "sealed" : undefined }),
    card("letters-opened", letters ? letters.opened : lettersRead === "failed" ? "Failed" : "–", { unit: letters ? "opened" : undefined }),
    ...(["portfolio", "portfolio-timeline", "portfolio-experience"] as const).map((id) => cardShown(id) && card(id, "Open")),
  ];
  const customJournalCards = customJournals.map((j) => {
    const count = stats ? (stats.customNotes[j.id]?.n ?? 0) : pending;
    return (
      <StatCard key={customJournalCard(j.id)}
        title={j.name}
        icon={<GroupIcon name="book" />}
        href={`/tabs/journals/${j.id}`}
        value={count}
        unit={noteUnit(count)}
        rows={rowsByCard[customJournalCard(j.id)].filter((r) => JOURNAL_ROWS.some((d) => d.key === r.key && d.on)).map((r) => ({ label: r.label, value: rowValue(r) }))}
      />
    );
  });
  const dailyCards = [
    cardShown("weight") && card("weight", w ? (w.latest?.toFixed(1) ?? "–") : pending, { unit: w?.latest != null ? "lb" : undefined, accent: true }),
    cardShown("lifts") && card("lifts", liftoff.data ? liftoff.data.week : liftoff.failed ? "Failed" : "–", { unit: liftoff.data ? "this wk" : undefined }),
    cardShown("nutrition") && card("nutrition", n ? fmtNum(n.cal) : pending, { unit: n ? "kcal" : undefined }),
    cardShown("meals") && card("meals", n ? n.meals : pending, { unit: n ? plural(n.meals, "meal", "meals") : undefined }),
    cardShown("foods") && card("foods", n ? n.foods : pending, { unit: n ? plural(n.foods, "food", "foods") : undefined }),
    cardShown("runs") && card("runs", runs ? runs.miles : pending, { unit: runs ? "mi this wk" : undefined }),
    cardShown("applications") && card("applications", ap ? ap.total : pending, { unit: ap ? "applications" : undefined }),
    cardShown("callbacks") && card("callbacks", cbs ? (cbs.Interview ?? 0) : pending, { unit: cbs ? "interviews" : undefined }),
    cardShown("leetcode") && card("leetcode", stats ? stats.leetcode.week : pending, { unit: stats ? "this wk" : undefined, accent: true }),
    cardShown("sysdesign") && card("sysdesign", stats ? stats.notes.sysdesign.n : pending, { unit: mockUnit(stats ? stats.notes.sysdesign.n : pending) }),
    cardShown("aiassisted") && card("aiassisted", stats ? stats.notes.aiassisted.n : pending, { unit: mockUnit(stats ? stats.notes.aiassisted.n : pending) }),
    cardShown("behavioral") && card("behavioral", mocks.rows ? (graded ? graded.avg! : "–") : mocks.failed ? "Failed" : "–", { unit: graded ? "/10 last" : undefined }),
    ...(["resume-base", "resume-bank", "resume-templates", "resume-files"] as const).map((id) => card(id, "Open")),
    cardShown("personal") && card("personal", notes("personal"), { unit: noteUnit(notes("personal")) }),
    cardShown("journal") && card("journal", notes("journal"), { unit: noteUnit(notes("journal")) }),
    cardShown("content") && card("content", notes("content"), { unit: noteUnit(notes("content")) }),
    ...customJournalCards,
    cardShown("experiences") && card("experiences", recs.rows ? recPending : recs.failed ? "Failed" : "–", { unit: recs.rows ? "to try" : undefined }),
    cardShown("experiences-done") && card("experiences-done", recDone ?? (recs.failed ? "Failed" : "–"), { unit: recDone != null ? "done" : undefined }),
    cardShown("chess") && chessKey && card("chess", chessToday ?? (chess.failed ? "Failed" : "–"), { unit: chessToday != null ? "today" : undefined }),
  ];

  const cardTitles = new Map<string, string>();
  for (const c of [...dailyCards, ...occasionalCards]) {
    if (isValidElement<{ title: string }>(c) && c.key !== null) cardTitles.set(String(c.key), c.props.title);
  }
  // A card inside a custom group isn't a card of its own; the group's card shows stats from its
  // members (lib/groupStats.ts): the first is its big number, the rest its rows.
  const grouped = new Set(viewGroups?.flatMap(g => g.memberIds));
  // The rows a member's own card shows; a card showing none falls back to all of them.
  const ownRows = (id: string) => {
    const own = cardDef(id) ? pickKeyedRows(id, cards, rowsByCard[id] ?? []) : rowsByCard[id] ?? [];
    return own.length || cards?.[id] ? own : (rowsByCard[id] ?? []);
  };
  const groupCards = (viewGroups ?? []).flatMap(g => {
    // An archived tracker drops out of its group, and a group with nothing left isn't shown.
    const members = g.memberIds.filter(id => cardTitles.has(id));
    if (!members.length) return [];
    const shownStats = groupStats(members, g.rows, id => [...new Set(ownRows(id).map(r => r.key))]).stats
      .flatMap(({ card, key }) => (rowsByCard[card] ?? []).filter(r => r.key === key).map(row => ({ card, row })));
    // A card that only opens a screen has no number to lead with.
    const head = shownStats[0]?.row.key === "about" ? null : shownStats[0]?.row;
    const rows = head ? shownStats.slice(1) : shownStats;
    // "Saved meals: Saved meals" says it once.
    const named = (card: string, label: string) => {
      const title = cardTitles.get(card) ?? card;
      return title.toLowerCase() === label.toLowerCase() ? title : `${title}: ${label}`;
    };
    // The big number says what it counts and, when that isn't the tracker's own name, whose it is.
    const headUnit = head && [head.unit, named(shownStats[0].card, head.label).toLowerCase() === head.label.toLowerCase() ? head.label.toLowerCase() : `${head.label.toLowerCase()} · ${cardTitles.get(shownStats[0].card)}`].filter(Boolean).join(" ");
    return [
      <StatCard key={groupCardId(g.id)}
        title={g.name}
        icon={<GroupIcon name={g.icon} />}
        href={`/tabs/group/${g.id}?tab=${encodeURIComponent(members[0])}`}
        value={head ? head.value : "Open"}
        unit={headUnit || undefined}
        rows={rows.map(({ card, row }) => ({ label: named(card, row.label), value: rowValue(row) }))}
      />,
    ];
  });
  const notGrouped = (c: ReactNode) => !(isValidElement(c) && c.key !== null && grouped.has(String(c.key)));
  // Whether this account has a card at all, for the first-load grouping (archived cards still go in their group).
  const canHave = useCallback((id: string) => cardAvailable(id, owner, features), [owner, features]);

  function renderHiddenTrackers(restore: (tab: string, to: "main" | "once") => void, editing: boolean) {
    return (
      <>
        {/* A failed archive read says so rather than pass for "none archived". */}
        {!archived && archivedFailed && (
          <section className="card pad" aria-label="Hidden trackers">
            <span className="label">Hidden trackers</span>
            <LoadFailed onRetry={reloadArchived} />
          </section>
        )}
        {archivedTabs.length > 0 && (
          <details key={editing ? "editing" : "browsing"} open={editing} className="card archived-acc hidden-trackers-acc">
            <summary>
              <span className="label">Hidden trackers ({archivedTabs.length})</span>
              <IconChevron />
            </summary>
            <p className="muted">These trackers are archived. Your history stays, but Chat won&rsquo;t log new entries here.{editing && " Bring one back to either section."}</p>
            {archivedTabs.map((t) => (
              <div key={t.key} className="row">
                <span className="row-label">{t.label}</span>
                {editing ? (
                  <span className="hidden-tracker-restore">
                    <button type="button" className="btn btn-sm" aria-label={`Move ${t.label} to Dashboard`}
                      disabled={dash.saving}
                      onClick={() => restore(t.key, "main")}>
                      Dashboard
                    </button>
                    <button type="button" className="btn btn-sm" aria-label={`Move ${t.label} to Once in a while`}
                      disabled={dash.saving}
                      onClick={() => restore(t.key, "once")}>
                      Once in a while
                    </button>
                  </span>
                ) : (
                  <Link href={t.href} className="hidden-tracker-link" aria-label={`Open ${t.label}`}><IconChevron /></Link>
                )}
              </div>
            ))}
          </details>
        )}
      </>
    );
  }

  return (
    <main className={arrived ? "screen arrive" : "screen"}>
      <ScreenHeader title="HOME" brand />
      {seasons?.current && (
        <CurrentSeason
          season={cards ? pickKeyedRows("longterm", cards, [{ key: "current", label: "Current", value: seasons.current }])[0]?.value ?? null : null}
        />
      )}
      {seasonsRead === "failed" && <Link className="btn" href="/tabs/long-term">Open Seasons <IconChevron /></Link>}
      {seasons?.count === 0 && onboarding?.seasonBannerDismissed && (
        <Link className="btn" href="/tabs/long-term/new">Start a season <IconChevron /></Link>
      )}
      {showSeasonBanner && <SeasonBanner onDismissed={refreshOnboarding} />}
      <Link className="btn btn-primary btn-block" href="/chat">
        <IconChat size={20} /> Log with Chat
      </Link>
      <Reminders />
      {shown("applications") && <ApplyReminders variant="banner" />}
      <DashboardLayout
        dash={dash}
        ready={!!archived && owner !== null}
        daily={[...groupCards, ...dailyCards.filter(notGrouped)]}
        occasional={occasionalCards.filter(notGrouped)}
        groups={groups}
        groupsFailed={groupsFailed}
        reloadGroups={reloadGroups}
        customJournalIds={customJournalIds}
        seed={{ ready: owner !== null && (customJournalRows !== null || journalsFailed), canHave }}
        titleOf={(id) => cardTitles.get(id) ?? groupableCard(id)?.title ?? customJournals.find((j) => customJournalCard(j.id) === id)?.name ?? id}
        archiveTabOf={(id) => {
          const t = archivableTab(groupableCard(id)?.tab ?? "");
          return t ? { tab: t.key, label: t.label } : null;
        }}
        renderHidden={renderHiddenTrackers}
      />
    </main>
  );
}
