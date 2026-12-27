"use client";

import Link from "next/link";
import { isValidElement, useCallback, useMemo, type ReactNode } from "react";
import { CardMenu } from "@/components/CardMenu";
import { GroupCard } from "@/components/GroupCard";
import { GroupIcon } from "@/components/GroupIcon";
import { IconChevron } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { StatCard } from "@/components/StatCard";
import { useArchivedTabs } from "./archivedTabs";
import { cardAvailable } from "./cardAvailable";
import { cardNames } from "./cardNames";
import type { CardMenuItem } from "./CardMenuItem";
import { cardOwnKeys } from "./cardOwnKeys";
import { customJournalCard } from "./customJournalCard";
import { fmtNum } from "./date";
import { useFeatures } from "./features/useFeatures";
import { groupableCard, type TrackerCard } from "./groupableCards";
import type { GroupCardData } from "./GroupCardData";
import { groupCardId } from "./groupCardId";
import { groupCardShown } from "./groupCardShown";
import { cardDef, inheritLegacyPicks, pickRows, rowValue } from "./homeCards";
import { useHomeCards } from "./homeCardsData";
import { JOURNAL_ROWS } from "./journalRows";
import { namedRows } from "./namedRows";
import { OWNER_ONLY_TABS } from "./ownerOnlyTabs";
import { prepToolHead } from "./prep/prepToolHead";
import { usePrepHiddenWith } from "./prep/usePrepHiddenWith";
import { SPECIALIST_TABS } from "./SPECIALIST_TABS";
import { ARCHIVABLE, tabLabel, type TabKey } from "./tabs";
import { tabShown } from "./tabShown";
import { useCardRows } from "./useCardRows";
import { useCardExamples } from "./examples/useCardExamples";
import { useDashboardDraft } from "./useDashboardDraft";
import { useIsOwner } from "./useIsOwner";
import { useTrackerGroupList } from "./useTrackerGroupList";

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/**
 * Home's dashboard: every card, built from live numbers, the edit draft behind them, and the
 * props for components/DashboardLayout.tsx (`layout`). Home and onboarding's dashboard step both
 * mount DashboardLayout from this, so the editor a new user meets is the one Home has.
 */
export function useDashboardCards() {
  // Archived tabs drop off the grid and sit in the accordion at the bottom.
  const { archived, chessKey, failed: archivedFailed, reload: reloadArchived } = useArchivedTabs();
  // Which rows each card shows (Settings > Dashboard cards); defaults until it loads. Picks made on the old Recruiting card carry over.
  // Home draws the last known picks, groups and order at once (lib/lastKnown.ts); an edit starts only from fresh ones.
  const { config: savedCards, fresh: cardsFresh, replace: replaceCards } = useHomeCards({ cached: true });
  const { groups, failed: groupsFailed, fresh: groupsFresh, reload: reloadGroups } = useTrackerGroupList({ cached: true });
  const owner = useIsOwner();
  const features = useFeatures();
  const shown = (k: TabKey) => !!archived && tabShown(k, archived, owner);
  const reads = useCardRows({ owner, shown, chessKey });
  const {
    rowsByCard: ownRows, stats, failed: statsFailed, statsFresh, reloadStats, recruitingFailed, pending, recruitingPending, liftoff, longTerm, recurring, letters, lettersRead, learning, due,
    recs, recPending, recDone, chess, chessToday, mocks, graded, customJournals, customJournalRows, journalsFailed, journals,
  } = reads;
  // Onboarding's examples stand in for an empty card's numbers, for display only (lib/examples).
  const example = useCardExamples(reads);
  const builtInRows: typeof ownRows = example ? Object.fromEntries(Object.entries(ownRows).map(([id, rows]) => [id, example(id)?.rows ?? rows])) : ownRows;
  const w = stats?.weight;
  const n = stats?.nutrition;
  const ap = stats?.applications;
  const rc = stats?.recruiting;
  const runs = stats?.runs;

  const customJournalIds = useMemo(() => (customJournalRows ?? []).filter((j) => j.dashboard_pinned !== false).map((j) => j.id), [customJournalRows]);
  // While editing, the dashboard shows the edit's draft: its groups, archive and stat picks, not the saved ones.
  const dash = useDashboardDraft({ groups, groupsFresh, reloadGroups, archived, reloadArchived, homeCards: cardsFresh ? savedCards : null, replaceHomeCards: replaceCards, customJournalIds });
  const viewArchived = useMemo(() => (dash.view ? new Set(dash.view.archived) : archived), [dash.view, archived]);
  const viewHomeCards = dash.view?.homeCards ?? savedCards;
  const cards = useMemo(() => inheritLegacyPicks(viewHomeCards), [viewHomeCards]);
  // What the owner renamed cards and their lines to, on Home only: groups and their preview read these rows too.
  const names = useMemo(() => cardNames(viewHomeCards), [viewHomeCards]);
  const rowsByCard: typeof ownRows = Object.fromEntries(Object.entries(builtInRows).map(([id, rows]) => [id, namedRows(id, rows, names[id])]));
  const viewGroups = dash.view?.groups ?? groups;
  // Whether a card is on Home: the account has it and its tracker isn't archived.
  const cardShown = (id: string) => !!viewArchived && groupCardShown(id, viewArchived, owner, features);
  // Talos Improvements lives in Settings, so it isn't listed here even when archived; nor is another
  // owner-only tab for anyone else, who can't unarchive it.
  // LeetCode and the mocks are Preparation's sections, not cards: Settings > Trackers turns them on and off.
  const archivableTab = (key: string) => (key !== "talos" && !SPECIALIST_TABS.includes(key as TabKey) && (owner || !OWNER_ONLY_TABS.includes(key as TabKey)) ? ARCHIVABLE.find((t) => t.key === key) : undefined);
  const archivedTabs = ARCHIVABLE.filter((t) => viewArchived?.has(t.key) && archivableTab(t.key));
  // The tools that come back with Preparation: those hidden with it, from the actions log, or, when
  // this edit hid it, the ones on before the edit. Undefined while the log is read.
  const hiddenWith = usePrepHiddenWith(archived, owner);
  const base = dash.saved?.archived;
  const prepAlso = base && !base.includes("prep") ? SPECIALIST_TABS.filter((t) => !base.includes(t) && tabShown(t, null, owner)) : hiddenWith === undefined ? undefined : hiddenWith ?? [];
  // What each card says after its big number before it's renamed, and whether that changes with the
  // count ("1 interview"): the unit field's placeholder and hint.
  const builtInUnits = new Map<string, { unit: string; counted: boolean }>();
  /** The unit a card shows: what it was renamed to, but only where it has one of its own (not while it loads). */
  const shownUnit = (id: string, unit: string | undefined, counted: boolean) => {
    if (!unit) return undefined;
    builtInUnits.set(id, { unit, counted });
    return names[id]?.unit ?? unit;
  };
  /** One card of the fixed list: its title, icon and address come from lib/groupableCards.ts, the rest from this screen's numbers. */
  const card = (id: string, value: ReactNode, extra: { unit?: string; counted?: true; accent?: boolean; title?: string } = {}) => {
    const def = groupableCard(id) as TrackerCard;
    const ex = example?.(id);
    return (
      <StatCard key={id}
        title={names[id]?.title ?? extra.title ?? def.title}
        icon={<GroupIcon name={def.icon} />}
        href={def.href}
        value={ex ? ex.value : value}
        unit={shownUnit(id, ex ? ex.unit : extra.unit, !!extra.counted)}
        accent={extra.accent}
        example={!!ex}
        rows={cardDef(id) ? pickRows(id, cards, rowsByCard[id]) : rowsByCard[id].map((r) => ({ label: r.label, value: rowValue(r) }))}
      />
    );
  };
  const noteUnit = (count: number | string) => (typeof count === "number" ? plural(count, "entry", "entries") : undefined);
  const allNotes = journals ? journals.n : pending;
  // Preparation with its own log hidden leads with its first section's number instead.
  const prepHead = archived && !shown("prep") ? prepToolHead(rowsByCard.prep ?? []) : null;

  const occasionalCards = [
    cardShown("learning") && card("learning", learning.rows ? due.length : learning.failed ? "Failed" : "–", {
      unit: learning.rows ? plural(due.length, "lesson today", "lessons today") : undefined, counted: true,
    }),
    cardShown("reminders") && card("reminders", longTerm.rows ? longTerm.rows.length : longTerm.failed ? "Failed" : "–", {
      unit: longTerm.rows ? plural(longTerm.rows.length, "reminder", "reminders") : undefined, counted: true,
    }),
    cardShown("recurring") && card("recurring", recurring.rows ? recurring.rows.length : recurring.failed ? "Failed" : "–", {
      unit: recurring.rows ? plural(recurring.rows.length, "reminder", "reminders") : undefined, counted: true,
    }),
    card("letters", letters ? letters.sealed : lettersRead === "failed" ? "Failed" : "–", { unit: letters ? "sealed" : undefined }),
    card("letters-opened", letters ? letters.opened : lettersRead === "failed" ? "Failed" : "–", { unit: letters ? "opened" : undefined }),
    ...(["portfolio", "portfolio-timeline", "portfolio-experience"] as const).map((id) => cardShown(id) && card(id, undefined)),
  ];
  const customJournalCards = customJournals.map((j) => {
    const ex = example?.(customJournalCard(j.id));
    const count = ex ? ex.value : stats ? (stats.customNotes[j.id]?.n ?? 0) : pending;
    return (
      <StatCard key={customJournalCard(j.id)}
        title={j.name}
        icon={<GroupIcon name={j.icon ?? "book"} />}
        href={`/tabs/journals/${j.id}`}
        value={count}
        unit={shownUnit(customJournalCard(j.id), ex ? ex.unit : noteUnit(count), true)}
        example={!!ex}
        rows={rowsByCard[customJournalCard(j.id)].filter((r) => JOURNAL_ROWS.some((d) => d.key === r.key && d.on)).map((r) => ({ label: r.label, value: rowValue(r) }))}
      />
    );
  });
  const dailyCards = [
    cardShown("weight") && card("weight", w ? (w.latest?.toFixed(1) ?? "–") : pending, { unit: w?.latest != null ? "lb" : undefined, accent: true }),
    cardShown("lifts") && card("lifts", liftoff.data ? liftoff.data.week : liftoff.failed ? "Failed" : "–", { unit: liftoff.data ? "this wk" : undefined }),
    cardShown("nutrition") && card("nutrition", n ? fmtNum(n.cal) : pending, { unit: n ? "kcal" : undefined }),
    cardShown("meals") && card("meals", n ? n.meals : pending, { unit: n ? plural(n.meals, "meal", "meals") : undefined, counted: true }),
    cardShown("foods") && card("foods", n ? n.foods : pending, { unit: n ? plural(n.foods, "food", "foods") : undefined, counted: true }),
    cardShown("runs") && card("runs", runs ? runs.miles : pending, { unit: runs ? "mi this wk" : undefined }),
    cardShown("applications") && card("applications", ap ? ap.total : recruitingPending, { unit: ap ? "applied" : undefined }),
    cardShown("callbacks") && card("callbacks", rc ? rc.held.allTime.interviews : recruitingPending, { unit: rc ? `${plural(rc.held.allTime.interviews, "interview", "interviews")} held` : undefined, counted: true }),
    cardShown("prep") && (prepHead
      ? card("prep", prepHead.value, { unit: prepHead.unit, counted: true })
      : card("prep", rc?.prep ? rc.prep.week.entries : rc ? undefined : recruitingPending, { unit: rc?.prep ? `${plural(rc.prep.week.entries, "entry", "entries")} this wk` : undefined, counted: true })),
    ...(["contacts", "resume"] as const).map((id) => cardShown(id) && card(id, undefined)),
    cardShown("personal") && card("personal", allNotes, { unit: noteUnit(allNotes), counted: true }),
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
    <GroupCard key={groupCardId(g.id)} group={g} data={groupCardData} title={g.name} icon={<GroupIcon name={g.icon} />} unit={names[groupCardId(g.id)]?.unit} />
  ));
  const notGrouped = (c: ReactNode) => !(isValidElement(c) && c.key !== null && grouped.has(String(c.key)));
  // Whether this account has a card at all, for the first-load grouping (archived cards still go in their group).
  const canHave = useCallback((id: string) => cardAvailable(id, owner, features), [owner, features]);

  function renderHiddenTrackers(menuOf: (tab: string, also: readonly string[]) => CardMenuItem[], editing: boolean) {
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
            <p className="muted">These trackers are archived. Your history stays, but Chat won&rsquo;t log new entries here.{editing && " Use ⋯ to bring one back."}</p>
            {archivedTabs.map((t) => (
              <div key={t.key} className="row">
                <span className="row-label">
                  {t.label}
                  {t.key === "prep" && !!prepAlso?.length && <span className="faint hidden-tracker-with">With {prepAlso.map((k) => tabLabel(k)).join(", ")}</span>}
                </span>
                {editing ? (
                  <CardMenu title={t.label} items={menuOf(t.key, t.key === "prep" ? prepAlso ?? [] : [])} disabled={dash.saving || (t.key === "prep" && !prepAlso)} />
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

  return {
    archived,
    owner,
    shown,
    /** The stat picks shown (the draft's while editing), with legacy picks carried over. */
    cards,
    dash,
    archivedFailed,
    reloadArchived,
    chessKey,
    /** Everything DashboardLayout needs but `hosted`. */
    layout: {
      dash,
      ready: !!archived && owner !== null,
      daily: [...groupCards, ...dailyCards.filter(notGrouped)],
      occasional: occasionalCards.filter(notGrouped),
      groups,
      groupsFailed,
      reloadGroups,
      customJournalIds,
      groupCardData,
      seed: { ready: owner !== null && (customJournalRows !== null || journalsFailed), canHave },
      /** This visit's reads of the layout, the stat picks and the stats have answered (or the stats failed). */
      fresh: dash.fresh && cardsFresh && (statsFresh || statsFailed),
      /** What a card and its lines say before they're renamed: the rename fields' placeholders. */
      builtIn: {
        title: (id: string) => groupableCard(id)?.title ?? id,
        label: (id: string, key: string) => builtInRows[id]?.find((r) => r.key === key)?.label,
        /** A card's own unit; a group's comes from its big number's line (lib/groupHeadUnit.ts). */
        unit: (id: string) => builtInUnits.get(id),
        /** The pills a status or stage line shows now, each with what it counts and its built-in label. */
        values: (id: string, key: string) => (builtInRows[id] ?? []).flatMap((r) => (r.key === key && r.of !== undefined ? [{ of: r.of, label: r.label }] : [])),
      },
      names,
      titleOf: (id: string) => cardTitles.get(id) ?? groupableCard(id)?.title ?? customJournals.find((j) => customJournalCard(j.id) === id)?.name ?? id,
      archiveTabOf: (id: string) => {
        const t = archivableTab(groupableCard(id)?.tab ?? "");
        return t ? { tab: t.key, label: t.label } : null;
      },
      renderHidden: renderHiddenTrackers,
      // A card is a link, so its Retry can't sit inside it: one line above the cards says what failed.
      notice: statsFailed
        ? <LoadFailed message="Couldn’t refresh your Home numbers." onRetry={() => void reloadStats()} />
        : recruitingFailed
          ? <LoadFailed message="Couldn’t load Applications, Callbacks and Preparation." onRetry={() => void reloadStats()} />
          : null,
    },
  };
}
