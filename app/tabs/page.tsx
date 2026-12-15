"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { ApplyReminders } from "@/components/ApplyReminders";
import { Reminders } from "@/components/Reminders";
import { SeasonBanner } from "@/components/SeasonBanner";
import {
  IconBell, IconBook, IconBriefcase, IconCalendar, IconCap, IconChess, IconChevron,
  IconGlobe, IconMail, IconRun, IconScale, IconStar, IconUtensils,
} from "@/components/Icons";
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
import { pickRows } from "@/lib/homeCards";
import { useHomeCards } from "@/lib/homeCardsData";
import { useLiftsSummary } from "@/lib/liftoffData";
import { dueToday, useCurriculums } from "@/lib/learning/data";
import { useExperiences } from "@/lib/experiencesData";
import { GROUPS } from "@/lib/tabGroups";
import { onceFold } from "@/lib/onceFold";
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

/** The current season's name and how many seasons there are, for the Long Term card. */
function useSeasonSummary() {
  const [v, setV] = useState<{ current: string | null; count: number } | "failed" | null>(null);
  const reload = useCallback(() => {
    createClient().from("seasons").select("name, position").is("deleted_at", null).order("position", { ascending: false })
      .then(({ data, error }) => setV(error ? "failed" : { current: data[0]?.name ?? null, count: data.length }));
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
  const { archived, failed: archivedFailed, reload: reloadArchived } = useArchivedTabs();
  // Which rows each card shows (Settings > Home cards); defaults until it loads.
  const { config: cards } = useHomeCards();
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
  const longTerm = useLongTermReminders();
  // The next long-term reminder still waiting to show up on TALOS.
  const nextUp = longTerm.rows?.find((r) => !r.surfaced);
  const owner = useIsOwner();
  const shown = (k: TabKey) => tabShown(k, archived, owner);
  // Talos Improvements lives in Settings, so it isn't listed here even when archived; nor is another
  // owner-only tab for anyone else, who can't unarchive it.
  const archivedTabs = ARCHIVABLE.filter((t) => archived?.has(t.key) && t.key !== "talos" && (owner || !OWNER_ONLY_TABS.includes(t.key)));
  // Personal, the owner's Work & Content journals, and user-created custom journals share one Journals card.
  const { rows: customJournalRows } = useJournals();
  const customJournals = customJournalRows ?? [];
  const journals = GROUPS.journals.filter((j) => shown(j.key));
  const ownerJournals = owner === true ? OWNER_JOURNALS.filter((j) => !(archived as ReadonlySet<string> | null)?.has(j.key)) : [];
  const journalCount = stats
    ? journals.reduce((a, j) => a + stats.notes[j.key].n, 0)
      + ownerJournals.reduce((a, j) => a + stats.notes[j.key].n, 0)
      + customJournals.reduce((a, j) => a + (stats.customNotes[j.id]?.n ?? 0), 0)
    : null;
  // Occasional tabs, folded away under "Once in a while" for the owner and in the grid for anyone else (lib/onceFold.ts): Learning and Long Term (unless archived), Long-Term Reminders, Future Letters and the sites.
  const features = useFeatures();
  const occasionalSites = ONCE_IN_A_WHILE.filter((t) => shownUnlessOff(features, t.feature));
  const fold = onceFold(owner);
  const occasional = (shown("learning") ? 1 : 0) + 1 + 2 + occasionalSites.length;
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
  const chess = useChess();
  const chessDay = dayBounds();
  const chessToday = chess.data ? fmtRecord(dayRecord(chess.data.games, chessDay.start, chessDay.end)) : null;
  const rapidChange = chess.data ? daySummary(chess.data.games, chessDay.start, chessDay.end).rapid.change : null;
  const nextLesson = learning.rows?.filter((r) => r.status === "active" && r.next?.date).sort((a, b) => a.next!.date!.localeCompare(b.next!.date!))[0];

  // Normal-size in the grid; compact inside the owner's fold.
  const occasionalCards = (
    <>
      {/* Learning: moved out of the daily grid; lessons due today still show at the top of Watch. */}
      {shown("learning") && (
        <StatCard
          compact={fold === "fold"}
          title="Learning"
          icon={<IconCap size={22} />}
          href="/tabs/learning"
          value={learning.rows ? due.length : learning.failed ? "Failed" : "–"}
          unit={learning.rows ? (due.length === 1 ? "lesson today" : "lessons today") : undefined}
          rows={pickRows("learning", cards, [
            { key: "next", label: "Next", value: nextLesson ? nextLesson.next!.title : "–" },
            { key: "active", label: "Active", value: learning.rows ? learning.rows.filter((r) => r.status === "active").length : "–" },
          ])}
        />
      )}
      <StatCard
        compact={fold === "fold"}
        title="Seasons"
        icon={<IconCalendar size={22} />}
        href="/tabs/long-term"
        value={seasons ? seasons.count : seasonsRead === "failed" ? "Failed" : "–"}
        unit={seasons ? (seasons.count === 1 ? "season" : "seasons") : undefined}
        rows={pickRows("longterm", cards, [{ key: "current", label: "Current", value: seasons?.current ?? "–" }])}
      />
      <StatCard
        compact={fold === "fold"}
        title="Long-Term Reminders"
        icon={<IconBell size={22} />}
        href="/tabs/reminders"
        value={longTerm.rows ? longTerm.rows.length : longTerm.failed ? "Failed" : "–"}
        unit={longTerm.rows ? (longTerm.rows.length === 1 ? "reminder" : "reminders") : undefined}
        rows={pickRows("reminders", cards, [{ key: "next", label: "Next shows", value: nextUp ? fmtDay(nextUp.surface) : "–" }])}
      />
      <StatCard
        compact={fold === "fold"}
        title="Future Letters"
        icon={<IconMail size={22} />}
        href="/tabs/letters"
        value={letters ? letters.sealed : lettersRead === "failed" ? "Failed" : "–"}
        unit={letters ? "sealed" : undefined}
        rows={pickRows("letters", cards, [{ key: "next", label: "Next unlocks", value: letters?.next ? fmtDay(toISO(new Date(letters.next))) : "–" }])}
      />
      {occasionalSites.map((t) => (
        <StatCard key={t.key} compact={fold === "fold"} title={t.label} icon={<IconGlobe size={22} />} href={t.href} value="Site" rows={[{ label: t.sub, value: "" }]} />
      ))}
    </>
  );

  return (
    <main className={arrived ? "screen arrive" : "screen"}>
      <ScreenHeader title="TALOS" brand />
      <Reminders />
      {showSeasonBanner && <SeasonBanner onDismissed={refreshOnboarding} />}
      {shown("applications") && <ApplyReminders variant="banner" />}
      <div className="grid-2">
        {shown("weight") && (
        <StatCard
          title="Weight"
          icon={<IconScale size={22} />}
          href="/tabs/weight"
          value={w ? (w.latest?.toFixed(1) ?? "–") : pending}
          unit={w?.latest != null ? "lb" : undefined}
          accent
          rows={pickRows("weight", cards, [
            { key: "thisWeek", label: `This wk${w?.thisWeek ? `, ${w.thisWeek.n}d` : ""}`, value: w?.thisWeek?.avg.toFixed(1) ?? "–" },
            { key: "lastWeek", label: "Last wk", value: w?.lastWeek?.avg.toFixed(1) ?? "–" },
            // Lifts lives in Weight (Weight | Lifts).
            { key: "lifts", label: "Workouts this wk", value: liftoff.data ? liftoff.data.week : liftoff.failed ? "Failed" : "–" },
          ])}
        />
        )}
        {shown("nutrition") && (
        <StatCard
          title="Nutrition"
          icon={<IconUtensils size={22} />}
          href="/tabs/nutrition"
          value={n ? fmtNum(n.cal) : pending}
          unit={n ? "kcal" : undefined}
          rows={pickRows("nutrition", cards, [
            { key: "target", label: "Target", value: n ? fmtNum(n.calTarget) : "–" },
            { key: "protein", label: "Protein", value: n ? `${Number.isInteger(n.p) ? n.p : n.p.toFixed(1)} / ${n.pTarget} g` : "–" },
          ])}
        />
        )}
        {/* Interviews (LeetCode, System Design, AI-Assisted, Behavioral) live in Recruiting now, with no card of their own. */}
        {shown("runs") && (
        <StatCard
          title="Runs"
          icon={<IconRun size={22} />}
          href="/tabs/runs"
          value={runs ? runs.miles : pending}
          unit={runs ? "mi this wk" : undefined}
          rows={pickRows("runs", cards, [
            { key: "count", label: "Runs this wk", value: runs ? runs.week : "–" },
            { key: "last", label: "Last", value: runs?.last ? `${runs.last.miles} mi, ${fmtDay(runs.last.date)}` : "–" },
          ])}
        />
        )}
        {/* Applications and Callbacks share one Recruiting card; each half hides when its tab is archived. */}
        {(shown("applications") || shown("callbacks")) && (
        <StatCard
          title="Recruiting"
          icon={<IconBriefcase size={22} />}
          href={`/tabs/recruiting?tab=${shown("applications") ? "applications" : "callbacks"}`}
          value={shown("applications") ? (ap ? ap.total : pending) : cbs ? (cbs.Interview ?? 0) : pending}
          unit={shown("applications") ? (ap ? "applications" : undefined) : cbs ? "interviews" : undefined}
          rows={pickRows("recruiting", cards, [
            ...(shown("applications") && shown("callbacks") ? [{ key: "interviews", label: "Interviews", value: cbs ? (cbs.Interview ?? 0) : "–" }] : []),
            ...(shown("callbacks") ? [{ key: "oas", label: "OAs", value: cbs ? (cbs.OA ?? 0) : "–" }, { key: "recruiter", label: "Recruiter", value: cbs ? (cbs.Recruiter ?? 0) : "–" }] : []),
            // Statuses: on when picked, and (on an untouched card) whenever Callbacks is archived, as before.
            ...(shown("applications") && ap ? apStatuses.map((st) => ({ key: "statuses", label: st, value: ap.byStatus[st], fallback: !shown("callbacks") })) : []),
          ])}
        />
        )}
        {(journals.length > 0 || ownerJournals.length > 0 || customJournals.length > 0) && (
        <StatCard
          title="Journals"
          icon={<IconBook size={22} />}
          href={`/tabs/journals?tab=${journals[0]?.tab ?? ownerJournals[0]?.tab ?? customJournals[0].id}`}
          value={journalCount ?? pending}
          unit={journalCount != null ? (journalCount === 1 ? "entry" : "entries") : undefined}
          rows={pickRows("journals", cards, [
            ...journals.map((j) => ({ key: j.key, label: j.label, value: stats ? stats.notes[j.key].n : "–" })),
            ...ownerJournals.map((j) => ({ key: j.key, label: j.label, value: stats ? stats.notes[j.key].n : "–", fallback: true })),
            ...customJournals.map((j) => ({ key: `custom:${j.id}`, label: j.name, value: stats ? (stats.customNotes[j.id]?.n ?? 0) : "–", fallback: true })),
          ])}
        />
        )}
        {shown("experiences") && (
        <StatCard
          title="Recommendations"
          icon={<IconStar size={22} />}
          href="/tabs/experiences"
          value={recs.rows ? recPending : recs.failed ? "Failed" : "–"}
          unit={recs.rows ? "to try" : undefined}
          rows={pickRows("experiences", cards, [
            { key: "latest", label: "Latest", value: recLatest?.title ?? "–" },
            { key: "done", label: "Done", value: recs.rows ? recs.rows.length - recPending : "–" },
          ])}
        />
        )}
        {shown("chess") && chess.off === false && (
        <StatCard
          title="Chess"
          icon={<IconChess size={22} />}
          href="/tabs/chess"
          value={chessToday ?? (chess.failed ? "Failed" : "–")}
          unit={chessToday != null ? "today" : undefined}
          rows={pickRows("chess", cards, [
            { key: "rapid", label: "Rapid", value: chess.data?.stats.rapid.rating ?? "–" },
            { key: "blitz", label: "Blitz", value: chess.data?.stats.blitz.rating ?? "–" },
            { key: "rapidChange", label: "Rapid today", value: rapidChange != null ? fmtChange(rapidChange) : "–" },
          ])}
        />
        )}
        {fold === "grid" && occasionalCards}
      </div>

      {/* Once in a while: the owner's occasional tabs, folded away below the daily ones. */}
      {fold === "fold" && (
      <details className="card archived-acc once-acc">
        <summary>
          <span className="label">Once in a while ({occasional})</span>
          <IconChevron />
        </summary>
        <div className="grid-2">{occasionalCards}</div>
      </details>
      )}

      {/* Until archived tabs load, every tab shows; a failed read says so rather than pass for "none archived". */}
      {!archived && archivedFailed && (
        <section className="card pad" aria-label="Archived">
          <span className="label">Archived</span>
          <LoadFailed onRetry={reloadArchived} />
        </section>
      )}
      {archivedTabs.length > 0 && (
        <details className="card archived-acc">
          <summary>
            <span className="label">Archived ({archivedTabs.length})</span>
            <IconChevron />
          </summary>
          {archivedTabs.map((t) => (
            <Link key={t.key} href={t.href} className="row">
              <span className="row-label">{t.label}</span>
              <IconChevron />
            </Link>
          ))}
        </details>
      )}
    </main>
  );
}
