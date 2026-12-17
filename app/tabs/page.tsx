"use client";

import { DashboardLayout } from "@/components/DashboardLayout";
import { FLAGS } from "@/lib/flags";
import Link from "next/link";
import { isValidElement, useCallback, useEffect, useState, type ReactNode } from "react";
import { createClient } from "@/utils/supabase/client";
import { ApplyReminders } from "@/components/ApplyReminders";
import { Reminders } from "@/components/Reminders";
import { CurrentSeason } from "@/components/CurrentSeason";
import { SeasonBanner } from "@/components/SeasonBanner";
import {
  IconBell, IconBook, IconBriefcase, IconChat, IconCap, IconChess, IconChevron,
  IconGlobe, IconMail, IconRun, IconScale, IconStar, IconUtensils,
} from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { StatCard } from "@/components/StatCard";
import { ScreenHeader } from "@/components/ui";
import { fmtDay, fmtNum, logicalToday, toISO, weekStart } from "@/lib/date";
import { shownStatuses } from "@/lib/applicationStatuses";
import { useOwnerList } from "@/lib/useOwnerList";
import { setTabArchived, useArchivedTabs } from "@/lib/archivedTabs";
import { useLongTermReminders } from "@/lib/generalReminders";
import { useHomeStats } from "@/lib/homeStats";
import { useJournals } from "@/lib/journalsData";
import { cardDef, pickKeyedRows, pickRows, type KeyedRow } from "@/lib/homeCards";
import { useHomeCards } from "@/lib/homeCardsData";
import { useLiftsSummary } from "@/lib/liftoffData";
import { dueToday, useCurriculums } from "@/lib/learning/data";
import { useExperiences } from "@/lib/experiencesData";
import { GroupIcon } from "@/components/GroupIcon";
import { groupCardId } from "@/lib/groupCardId";
import { pickGroupRows } from "@/lib/pickGroupRows";
import { useTrackerGroupList } from "@/lib/useTrackerGroupList";
import { GROUPS, groupHref } from "@/lib/tabGroups";
import { OWNER_JOURNALS } from "@/lib/ownerJournals";
import { OWNER_ONLY_TABS } from "@/lib/ownerOnlyTabs";
import { ARCHIVABLE, ONCE_IN_A_WHILE, type TabKey } from "@/lib/tabs";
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

/** How many future letters are sealed and when the next unlocks (dates only, never text). */
function useSealedSummary() {
  const [v, setV] = useState<{ sealed: number; next: string | null } | "failed" | null>(null);
  useEffect(() => {
    createClient().from("future_letters").select("deliver_at").is("opened_at", null).order("deliver_at")
      .then(({ data, error }) => setV(error ? "failed" : { sealed: data.length, next: data[0]?.deliver_at ?? null }));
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
  // Which rows each card shows (Settings > Dashboard cards); defaults until it loads.
  const { config: cards } = useHomeCards();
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
  const shown = (k: TabKey) => !!archived && tabShown(k, archived, owner);
  // Talos Improvements lives in Settings, so it isn't listed here even when archived; nor is another
  // owner-only tab for anyone else, who can't unarchive it.
  const [restoring, setRestoring] = useState<TabKey | null>(null);
  const [restoreFailed, setRestoreFailed] = useState<TabKey | null>(null);

  async function restoreTracker(key: TabKey, placeOnDashboard: (id: string, defaultsToOnce: boolean) => Promise<boolean>) {
    setRestoring(key);
    setRestoreFailed(null);
    const cardId = GROUPS.interviews.some(tab => tab.key === key) ? "interviews"
      : key === "applications" || key === "callbacks" ? "recruiting"
      : key === "personal" ? "journals" : key;
    try {
      if (!await placeOnDashboard(cardId, key === "learning") || !await setTabArchived(key, false)) {
        setRestoreFailed(key);
      } else {
        await reloadArchived();
      }
    } catch {
      setRestoreFailed(key);
    } finally {
      setRestoring(null);
    }
  }

  const archivedTabs = ARCHIVABLE.filter((t) => archived?.has(t.key) && t.key !== "talos" && (owner || !OWNER_ONLY_TABS.includes(t.key)));
  // Personal, the owner's Work & Content journals, and user-created custom journals share one Journals card.
  const { rows: customJournalRows } = useJournals();
  const customJournals = customJournalRows ?? [];
  const journals = GROUPS.journals.filter((j) => shown(j.key));
  const ownerJournals = owner === true && archived ? OWNER_JOURNALS.filter((j) => !(archived as ReadonlySet<string> | null)?.has(j.key)) : [];
  const journalCount = stats
    ? journals.reduce((a, j) => a + stats.notes[j.key].n, 0)
      + ownerJournals.reduce((a, j) => a + stats.notes[j.key].n, 0)
      + customJournals.reduce((a, j) => a + (stats.customNotes[j.id]?.n ?? 0), 0)
    : null;
  const features = useFeatures();
  const occasionalSites = ONCE_IN_A_WHILE.filter((t) => shownUnlessOff(features, t.feature));
  const lettersRead = useSealedSummary();
  const letters = lettersRead === "failed" ? null : lettersRead;
  // Learning: lessons due today across curriculums, and the soonest one coming up.
  const learning = useCurriculums();
  const due = learning.rows ? dueToday(learning.rows) : [];
  // Recommendations: how many are still to try, and the most recent one done.
  const recs = useExperiences();
  const recPending = recs.rows ? recs.rows.filter((r) => r.status === "pending").length : 0;
  const recLatest = recs.rows?.find((r) => r.status === "completed");
  // Chess: today's W-L record (4 AM day), rapid and blitz ratings, and rapid's change today, live from chess.com.
  const chess = useChess(FLAGS.automaticRequests && shown("chess") ? chessKey : undefined);
  const chessDay = dayBounds();
  const chessToday = chess.data ? fmtRecord(dayRecord(chess.data.games, chessDay.start, chessDay.end)) : null;
  const rapidChange = chess.data ? daySummary(chess.data.games, chessDay.start, chessDay.end).rapid.change : null;
  const nextLesson = learning.rows?.filter((r) => r.status === "active" && r.next?.date).sort((a, b) => a.next!.date!.localeCompare(b.next!.date!))[0];

  const interviews = GROUPS.interviews.filter(tab => shown(tab.key));
  const interviewsRows: KeyedRow<ReactNode>[] = interviews.map(tab => ({ key: tab.key, label: tab.label, value: "" }));
  const learningRows: KeyedRow<ReactNode>[] = [
          { key: "next", label: "Next", value: nextLesson ? nextLesson.next!.title : "–" },
          { key: "active", label: "Active", value: learning.rows ? learning.rows.filter((r) => r.status === "active").length : "–" },
        ];
  const remindersRows: KeyedRow<ReactNode>[] = [{ key: "next", label: "Next shows", value: nextUp ? fmtDay(nextUp.surface) : "–" }];
  const lettersRows: KeyedRow<ReactNode>[] = [{ key: "next", label: "Next unlocks", value: letters?.next ? fmtDay(toISO(new Date(letters.next))) : "–" }];
  const weightRows: KeyedRow<ReactNode>[] = [
          { key: "thisWeek", label: `This wk${w?.thisWeek ? `, ${w.thisWeek.n}d` : ""}`, value: w?.thisWeek?.avg.toFixed(1) ?? "–" },
          { key: "lastWeek", label: "Last wk", value: w?.lastWeek?.avg.toFixed(1) ?? "–" },
          // Lifts lives in Weight (Weight | Lifts).
          { key: "lifts", label: "Workouts this wk", value: liftoff.data ? liftoff.data.week : liftoff.failed ? "Failed" : "–" },
        ];
  const nutritionRows: KeyedRow<ReactNode>[] = [
          { key: "target", label: "Target", value: n ? fmtNum(n.calTarget) : "–" },
          { key: "protein", label: "Protein", value: n ? `${Number.isInteger(n.p) ? n.p : n.p.toFixed(1)} / ${n.pTarget} g` : "–" },
        ];
  const runsRows: KeyedRow<ReactNode>[] = [
          { key: "count", label: "Runs this wk", value: runs ? runs.week : "–" },
          { key: "last", label: "Last", value: runs?.last ? `${runs.last.miles} mi, ${fmtDay(runs.last.date)}` : "–" },
        ];
  const recruitingRows: KeyedRow<ReactNode>[] = [
          ...(shown("applications") && shown("callbacks") ? [{ key: "interviews", label: "Interviews", value: cbs ? (cbs.Interview ?? 0) : "–" }] : []),
          ...(shown("callbacks") ? [{ key: "oas", label: "OAs", value: cbs ? (cbs.OA ?? 0) : "–" }, { key: "recruiter", label: "Recruiter", value: cbs ? (cbs.Recruiter ?? 0) : "–" }] : []),
          // Statuses: on when picked, and (on an untouched card) whenever Callbacks is archived, as before.
          ...(shown("applications") && ap ? apStatuses.map((st) => ({ key: "statuses", label: st, value: ap.byStatus[st], fallback: !shown("callbacks") })) : []),
        ];
  const journalsRows: KeyedRow<ReactNode>[] = [
          ...journals.map((j) => ({ key: j.key, label: j.label, value: stats ? stats.notes[j.key].n : "–" })),
          ...ownerJournals.map((j) => ({ key: j.key, label: j.label, value: stats ? stats.notes[j.key].n : "–", fallback: true })),
          ...customJournals.map((j) => ({ key: `custom:${j.id}`, label: j.name, value: stats ? (stats.customNotes[j.id]?.n ?? 0) : "–", fallback: true })),
        ];
  const experiencesRows: KeyedRow<ReactNode>[] = [
          { key: "latest", label: "Latest", value: recLatest?.title ?? "–" },
          { key: "done", label: "Done", value: recs.rows ? recs.rows.length - recPending : "–" },
        ];
  const chessRows: KeyedRow<ReactNode>[] = [
          { key: "rapid", label: "Rapid", value: chess.data?.stats.rapid.rating ?? "–" },
          { key: "blitz", label: "Blitz", value: chess.data?.stats.blitz.rating ?? "–" },
          { key: "rapidChange", label: "Rapid today", value: rapidChange != null ? fmtChange(rapidChange) : "–" },
        ];

  const occasionalCards = [
    shown("learning") && (
      <StatCard key="learning"
        title="Learning"
        icon={<IconCap size={22} />}
        href="/tabs/learning"
        value={learning.rows ? due.length : learning.failed ? "Failed" : "–"}
        unit={learning.rows ? (due.length === 1 ? "lesson today" : "lessons today") : undefined}
        rows={pickRows("learning", cards, learningRows)}
      />
    ),
    owner && (
      <StatCard key="reminders"
        title="Long-Term Reminders"
        icon={<IconBell size={22} />}
        href="/tabs/reminders"
        value={longTerm.rows ? longTerm.rows.length : longTerm.failed ? "Failed" : "–"}
        unit={longTerm.rows ? (longTerm.rows.length === 1 ? "reminder" : "reminders") : undefined}
        rows={pickRows("reminders", cards, remindersRows)}
      />
    ),
    <StatCard key="letters"
      title="Future Letters"
      icon={<IconMail size={22} />}
      href="/tabs/letters"
      value={letters ? letters.sealed : lettersRead === "failed" ? "Failed" : "–"}
      unit={letters ? "sealed" : undefined}
      rows={pickRows("letters", cards, lettersRows)}
    />,
    ...occasionalSites.map((t) => (
      <StatCard key={t.key} title={t.label} icon={<IconGlobe size={22} />} href={t.href} value="Site" rows={[{ label: t.sub, value: "" }]} />
    )),
  ];
  const dailyCards = [
    interviews.length > 0 && (
      <StatCard key="interviews"
        title="Interviews"
        icon={<IconBriefcase size={22} />}
        href={groupHref("interviews", interviews[0].key)}
        value={interviews.length}
        unit={interviews.length === 1 ? "tracker" : "trackers"}
        rows={interviewsRows}
      />
    ),
    shown("weight") && (
      <StatCard key="weight"
        title="Weight"
        icon={<IconScale size={22} />}
        href="/tabs/weight"
        value={w ? (w.latest?.toFixed(1) ?? "–") : pending}
        unit={w?.latest != null ? "lb" : undefined}
        accent
        rows={pickRows("weight", cards, weightRows)}
      />
    ),
    shown("nutrition") && (
      <StatCard key="nutrition"
        title="Nutrition"
        icon={<IconUtensils size={22} />}
        href="/tabs/nutrition"
        value={n ? fmtNum(n.cal) : pending}
        unit={n ? "kcal" : undefined}
        rows={pickRows("nutrition", cards, nutritionRows)}
      />
    ),
    // Interviews (LeetCode, System Design, AI-Assisted, Behavioral) live in Recruiting now, with no card of their own.
    shown("runs") && (
      <StatCard key="runs"
        title="Runs"
        icon={<IconRun size={22} />}
        href="/tabs/runs"
        value={runs ? runs.miles : pending}
        unit={runs ? "mi this wk" : undefined}
        rows={pickRows("runs", cards, runsRows)}
      />
    ),
    // Applications and Callbacks share one Recruiting card; each half hides when its tab is archived.
    (shown("applications") || shown("callbacks")) && (
      <StatCard key="recruiting"
        title="Recruiting"
        icon={<IconBriefcase size={22} />}
        href={`/tabs/recruiting?tab=${shown("applications") ? "applications" : "callbacks"}`}
        value={shown("applications") ? (ap ? ap.total : pending) : cbs ? (cbs.Interview ?? 0) : pending}
        unit={shown("applications") ? (ap ? "applications" : undefined) : cbs ? "interviews" : undefined}
        rows={pickRows("recruiting", cards, recruitingRows)}
      />
    ),
    (journals.length > 0 || ownerJournals.length > 0 || customJournals.length > 0) && (
      <StatCard key="journals"
        title="Journals"
        icon={<IconBook size={22} />}
        href={`/tabs/journals?tab=${journals[0]?.tab ?? ownerJournals[0]?.tab ?? customJournals[0].id}`}
        value={journalCount ?? pending}
        unit={journalCount != null ? (journalCount === 1 ? "entry" : "entries") : undefined}
        rows={pickRows("journals", cards, journalsRows)}
      />
    ),
    shown("experiences") && (
      <StatCard key="experiences"
        title="Recommendations"
        icon={<IconStar size={22} />}
        href="/tabs/experiences"
        value={recs.rows ? recPending : recs.failed ? "Failed" : "–"}
        unit={recs.rows ? "to try" : undefined}
        rows={pickRows("experiences", cards, experiencesRows)}
      />
    ),
    shown("chess") && chessKey && (
      <StatCard key="chess"
        title="Chess"
        icon={<IconChess size={22} />}
        href="/tabs/chess"
        value={chessToday ?? (chess.failed ? "Failed" : "–")}
        unit={chessToday != null ? "today" : undefined}
        rows={pickRows("chess", cards, chessRows)}
      />
    ),
  ];

  // A card inside a custom group isn't a card of its own; the group's card shows the rows picked from its members.
  const rowsByCard: Record<string, KeyedRow<ReactNode>[]> = {
    learning: learningRows, reminders: remindersRows, letters: lettersRows, weight: weightRows, nutrition: nutritionRows,
    runs: runsRows, recruiting: recruitingRows, journals: journalsRows, experiences: experiencesRows, chess: chessRows, interviews: interviewsRows,
  };
  const cardTitles = new Map<string, string>();
  for (const card of [...dailyCards, ...occasionalCards]) {
    if (isValidElement<{ title: string }>(card) && card.key !== null) cardTitles.set(String(card.key), card.props.title);
  }
  const grouped = new Set(groups?.flatMap(g => g.memberIds));
  const groupCards = (groups ?? []).flatMap(g => {
    // An archived tracker drops out of its group, and a group with nothing left isn't shown.
    const members = g.memberIds.filter(id => cardTitles.has(id));
    if (!members.length) return [];
    const rows = pickGroupRows(members, g.rows, id => cardDef(id) ? pickKeyedRows(id, cards, rowsByCard[id] ?? []) : rowsByCard[id] ?? [], id => rowsByCard[id] ?? []);
    return [
      <StatCard key={groupCardId(g.id)}
        title={g.name}
        icon={<GroupIcon name={g.icon} />}
        href={`/tabs/group/${g.id}?tab=${members[0]}`}
        value={members.length}
        unit={members.length === 1 ? "tracker" : "trackers"}
        rows={rows.map(({ card, row }) => ({ label: `${cardTitles.get(card)}: ${row.label}`, value: row.value }))}
      />,
    ];
  });
  const notGrouped = (card: ReactNode) => !(isValidElement(card) && card.key !== null && grouped.has(String(card.key)));

  function renderHiddenTrackers(placeOnDashboard: (id: string, defaultsToOnce: boolean) => Promise<boolean>, blocked: boolean, editing: boolean) {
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
          <details className="card archived-acc hidden-trackers-acc">
            <summary>
              <span className="label">Hidden trackers ({archivedTabs.length})</span>
              <IconChevron />
            </summary>
            <p className="muted">These trackers are archived. Your history stays, but Chat won&rsquo;t log new entries here.</p>
            {archivedTabs.map((t) => (
              <div key={t.key} className="row">
                <span className="row-label">{t.label}</span>
                {editing && (
                  <button type="button" className="btn" aria-label={`Move ${t.label} to Dashboard`}
                    disabled={blocked || restoring !== null}
                    onClick={() => void restoreTracker(t.key, placeOnDashboard)}>
                    {restoring === t.key ? "Moving…" : "Move to Dashboard"}
                  </button>
                )}
                <Link href={t.href} className="hidden-tracker-link" aria-label={`Open ${t.label}`}><IconChevron /></Link>
              </div>
            ))}
            {restoreFailed && <p role="alert">Couldn’t move this tracker. Try again.</p>}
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
          season={cards ? pickRows("longterm", cards, [{ key: "current", label: "Current", value: seasons.current }])[0]?.value ?? null : null}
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
        ready={!!archived && owner !== null}
        daily={[...groupCards, ...dailyCards.filter(notGrouped)]}
        occasional={occasionalCards.filter(notGrouped)}
        groups={groups}
        groupsFailed={groupsFailed}
        reloadGroups={reloadGroups}
        restoring={restoring !== null}
        renderHidden={renderHiddenTrackers}
      />
    </main>
  );
}
