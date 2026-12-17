"use client";

import { DashboardLayout } from "@/components/DashboardLayout";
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
import { fmtNum } from "@/lib/date";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { cardDef, inheritLegacyPicks, pickKeyedRows, pickRows, rowValue } from "@/lib/homeCards";
import { useHomeCards } from "@/lib/homeCardsData";
import { useDashboardDraft } from "@/lib/useDashboardDraft";
import { useCardRows } from "@/lib/useCardRows";
import { GroupIcon } from "@/components/GroupIcon";
import { groupCardId } from "@/lib/groupCardId";
import { GroupCard } from "@/components/GroupCard";
import { cardOwnKeys } from "@/lib/cardOwnKeys";
import type { GroupCardData } from "@/lib/GroupCardData";
import { GroupCardDataContext } from "@/lib/GroupCardDataContext";
import { JOURNAL_ROWS } from "@/lib/journalRows";
import { useTrackerGroupList } from "@/lib/useTrackerGroupList";
import { customJournalCard } from "@/lib/customJournalCard";
import { groupableCard, type TrackerCard } from "@/lib/groupableCards";
import { groupCardShown } from "@/lib/groupCardShown";
import { cardAvailable } from "@/lib/cardAvailable";
import { OWNER_ONLY_TABS } from "@/lib/ownerOnlyTabs";
import { ARCHIVABLE, type TabKey } from "@/lib/tabs";
import { tabShown } from "@/lib/tabShown";
import { useIsOwner } from "@/lib/useIsOwner";
import { shownUnlessOff } from "@/lib/features/shownUnlessOff";
import { useFeatures } from "@/lib/features/useFeatures";
import { useArrival } from "@/lib/onboarding/useArrival";
import { seasonBannerShown } from "@/lib/onboarding/seasonBannerShown";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";
import { useDataChanged } from "@/lib/undo";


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

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export default function TabsPage() {
  const arrived = useArrival();
  // Archived tabs drop off the grid and sit in the accordion at the bottom.
  const { archived, chessKey, failed: archivedFailed, reload: reloadArchived } = useArchivedTabs();
  // Which rows each card shows (Settings > Dashboard cards); defaults until it loads. Picks made on the old Recruiting card carry over.
  const { config: savedCards, replace: replaceCards } = useHomeCards();
  const { groups, failed: groupsFailed, reload: reloadGroups } = useTrackerGroupList();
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
  const features = useFeatures();
  const shown = (k: TabKey) => !!archived && tabShown(k, archived, owner);
  const {
    rowsByCard, stats, pending, liftoff, longTerm, letters, lettersRead, learning, due,
    recs, recPending, recDone, chess, chessToday, mocks, graded, customJournals, customJournalRows, journalsFailed,
  } = useCardRows({ owner, shown, chessKey });
  const w = stats?.weight;
  const n = stats?.nutrition;
  const ap = stats?.applications;
  const cbs = stats?.callbacks;
  const runs = stats?.runs;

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
  // A card inside a custom group isn't a card of its own; the group's card shows stats from its members.
  const grouped = new Set(viewGroups?.flatMap(g => g.memberIds));
  const groupCardData: GroupCardData = {
    rowsOf: (id) => rowsByCard[id] ?? [],
    titleOf: (id) => cardTitles.get(id),
    ownKeys: (id) => cardOwnKeys(id, cards, rowsByCard[id] ?? []),
  };
  // An archived tracker drops out of its group, and a group with nothing left isn't shown.
  const groupCards = (viewGroups ?? []).filter(g => g.memberIds.some(id => cardTitles.has(id))).map(g => (
    <GroupCard key={groupCardId(g.id)} group={g} data={groupCardData} title={g.name} icon={<GroupIcon name={g.icon} />} />
  ));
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
                  <Link prefetch={false} href={t.href} className="hidden-tracker-link" aria-label={`Open ${t.label}`}><IconChevron /></Link>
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
      {seasonsRead === "failed" && <Link prefetch={false} className="btn" href="/tabs/long-term">Open Seasons <IconChevron /></Link>}
      {seasons?.count === 0 && onboarding?.seasonBannerDismissed && (
        <Link prefetch={false} className="btn" href="/tabs/long-term/new">Start a season <IconChevron /></Link>
      )}
      {showSeasonBanner && <SeasonBanner onDismissed={refreshOnboarding} />}
      <Link prefetch={false} className="btn btn-primary btn-block" href="/chat">
        <IconChat size={20} /> Log with Chat
      </Link>
      <Reminders />
      {shown("applications") && <ApplyReminders variant="banner" />}
      <GroupCardDataContext.Provider value={groupCardData}>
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
      </GroupCardDataContext.Provider>
    </main>
  );
}
