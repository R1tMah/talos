"use client";

import { cloneElement, isValidElement, useEffect, useState, type ReactElement, type ReactNode } from "react";
import { dashboardSections } from "@/lib/dashboardSections";
import { customJournalOf } from "@/lib/customJournalCard";
import { groupableCard } from "@/lib/groupableCards";
import { useHomeTiming } from "@/lib/useHomeTiming";
import { useSeedGroups } from "@/lib/useSeedGroups";
import { hiddenTrackerMenu } from "@/lib/hiddenTrackerMenu";
import { groupCardId } from "@/lib/groupCardId";
import { groupIdOf } from "@/lib/groupIdOf";
import type { TrackerGroup } from "@/lib/trackerGroup";
import type { DashboardDraft } from "@/lib/dashboardDraft";
import type { DashboardDraftState } from "@/lib/DashboardDraftState";
import type { GroupCardData } from "@/lib/GroupCardData";
import { GroupCardDataContext } from "@/lib/GroupCardDataContext";
import type { CardNames } from "@/lib/cardNames";
import { cardDef, inheritLegacyPicks } from "@/lib/homeCards";
import { nameableParts } from "@/lib/nameableParts";
import { SPECIALIST_TABS } from "@/lib/SPECIALIST_TABS";
import type { CardMenuItem } from "@/lib/CardMenuItem";
import { dashboardCardMenu, type DashboardCardAction } from "@/lib/dashboardCardMenu";
import { simpleCardMenu } from "@/lib/simpleCardMenu";
import { takeOutOfGroup } from "@/lib/takeOutOfGroup";
import { CardStatsSheet } from "./CardStatsSheet";
import { DashboardEditBar } from "./DashboardEditBar";
import { DashboardEditGrid } from "./DashboardEditGrid";
import { GroupSheet } from "./GroupSheet";
import { IconChevron } from "./Icons";

type CardProps = { title: string; icon: ReactNode; compact?: boolean };

/** The group sheet (a new group, or one to edit, with its members as the sheet starts), or a single card's stats. */
type Sheet = { group?: TrackerGroup; members: string[] } | { stats: string };

/**
 * Home's cards in their two sections, and the edit mode that rearranges them. While editing, the
 * cards look as they do on Home, each with a drag handle and a ⋯ menu (components/DashboardEditGrid.tsx).
 * Every change goes to the draft (lib/useDashboardDraft.ts): Done writes all of it at once, Cancel drops it.
 * Its props come from lib/useDashboardCards.tsx. `hosted` mounts it inside another screen (onboarding):
 * it opens straight into editing, on the draft `hosted.start` makes of the saved layout, and the
 * screen's own buttons stand in for Edit, Done and Cancel. Hosted, the advanced controls (Create
 * group, Restore default order, and naming groups, statistics and ungrouping in a card's ⋯ menu) sit
 * one step further in, behind More options (simpleCardMenu), and a group's ⋯ menu can take one
 * tracker out without the group sheet.
 */
export function DashboardLayout({ dash, daily, occasional, groups, groupsFailed, reloadGroups, customJournalIds, groupCardData, seed, fresh, ready, titleOf, builtIn, names, archiveTabOf, renderHidden, notice, hosted }: {
  dash: DashboardDraftState;
  daily: ReactNode[];
  occasional: ReactNode[];
  /** The saved groups, for the first-load grouping. What shows comes from `dash.view`. */
  groups: TrackerGroup[] | null;
  groupsFailed: boolean;
  reloadGroups: () => Promise<boolean>;
  /** Ids of the custom journals, each a card of its own. */
  customJournalIds: string[];
  /** What group cards (and the group sheet's preview) read their members' stats from. */
  groupCardData: GroupCardData;
  /** What the first-load grouping waits for and uses (lib/seedGroups.ts); `off` never runs it. */
  seed: { ready: boolean; canHave: (card: string) => boolean; off?: boolean };
  /** Every read Home waits on has answered this visit (the staging timing line, lib/useHomeTiming.ts). */
  fresh: boolean;
  ready: boolean;
  titleOf: (card: string) => string;
  /** What a card and its lines say when they aren't renamed. */
  builtIn: {
    title: (card: string) => string;
    label: (card: string, key: string) => string | undefined;
    /** A card's own unit, while it shows one, and whether it changes with the count. */
    unit: (card: string) => { unit: string; counted: boolean } | undefined;
    /** The pills a status or stage line shows now. */
    values: (card: string, key: string) => { of: string; label: string }[];
  };
  /** What cards and their lines are renamed to (the draft's while editing). */
  names: CardNames;
  /** The tracker a card's Hide action hides, or null for a card that can't be archived. */
  archiveTabOf: (card: string) => { tab: string; label: string } | null;
  /** Archived trackers; while editing, each can go back to either section. */
  renderHidden: (menuOf: (tab: string, also: readonly string[]) => CardMenuItem[], editing: boolean) => ReactNode;
  /** A failed stats read, said in words with Retry. */
  notice?: ReactNode;
  hosted?: { start?: (saved: DashboardDraft) => DashboardDraft };
}) {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const seeding = useSeedGroups({ ready: seed.ready && dash.fresh, off: seed.off, order: dash.order, groups, customJournalIds, canHave: seed.canHave, replaceOrder: dash.replaceOrder, reloadGroups });
  const draft = dash.draft;
  const shownGroups = dash.view?.groups ?? groups ?? [];
  // Only once the first-load grouping is done, so the draft starts from the grouped layout.
  const canEdit = !!dash.saved && !seeding.pending;
  const { editing, edit } = dash;
  const open = !!hosted && canEdit && ready && !editing;
  const start = hosted?.start;
  useEffect(() => {
    if (open) edit(start);
  }, [open, start, edit]);

  const loading = (!dash.order && !dash.orderFailed) || (!groups && !groupsFailed) || (!dash.orderFailed && !groupsFailed && seeding.pending);
  useHomeTiming({ on: !hosted, drawn: !loading, fresh: fresh && !seeding.pending, warm: !!dash.order && !dash.fresh, seeding: seeding.pending });
  if (loading) return <div role="status">Loading dashboard…</div>;

  const byId = new Map<string, ReactElement<CardProps>>();
  function collect(cards: ReactNode[]) {
    const ids: string[] = [];
    for (const card of cards) {
      if (isValidElement<CardProps>(card) && card.key !== null) {
        byId.set(card.key, card);
        ids.push(card.key);
      }
    }
    return ids;
  }
  const { main, once } = dashboardSections(collect(daily), collect(occasional), dash.view?.order ?? dash.order ?? []);

  // Cards that could go in a group: the ones on the dashboard, and those inside another group (they move).
  const groupable = (id: string) => !!groupableCard(id) || !!customJournalOf(id);
  const free = [...byId.keys()].filter(groupable);
  const membersOf = (except?: string) => shownGroups.filter(g => g.id !== except).flatMap(g => g.memberIds);
  const picks = inheritLegacyPicks(draft?.homeCards ?? null);

  function menu(id: string, compact: boolean, index: number, count: number, move: (to: number) => void): CardMenuItem[] {
    const group = shownGroups.find(g => g.id === groupIdOf(id));
    const archive = archiveTabOf(id);
    const actions = dashboardCardMenu({
      section: compact ? "once" : "main",
      index,
      count,
      isGroup: !!group,
      canGroup: groupable(id) && (shownGroups.length > 0 || free.some(other => other !== id)),
      customizable: !!group || (!!nameableParts(id) && !!draft?.homeCards),
      archivable: !!archive,
    });
    const newGroup = () => setSheet({ members: [id] });
    const items: Record<DashboardCardAction, () => CardMenuItem> = {
      editGroup: () => ({ key: "editGroup", label: "Edit group", hint: "Name, icon and which trackers are in it", onSelect: () => group && setSheet({ group, members: group.memberIds }) }),
      addToGroup: () => shownGroups.length
        ? { key: "addToGroup", label: "Add to group…", items: [
          ...[...shownGroups].sort((x, y) => x.name.localeCompare(y.name)).map(g => ({ key: g.id, label: g.name, onSelect: () => setSheet({ group: g, members: [...g.memberIds, id] }) })),
          { key: "new", label: "New group…", onSelect: newGroup },
        ] }
        : { key: "addToGroup", label: "Add to a new group…", onSelect: newGroup },
      customize: () => ({
        key: "customize",
        ...(cardDef(id) || group ? { label: "Customize displayed statistics" }
          : { label: "Rename", hint: customJournalOf(id) ? "Its unit and lines. The journal's name is its title." : "What the card and its lines say" }),
        onSelect: () => setSheet(group ? { group, members: group.memberIds } : { stats: id }) }),
      earlier: () => ({ key: "earlier", label: "Move earlier", onSelect: () => move(index - 1) }),
      later: () => ({ key: "later", label: "Move later", onSelect: () => move(index + 1) }),
      moveToOnce: () => ({ key: "moveToOnce", label: "Move to Once in a while", hint: "Still logs from Chat and by hand", onSelect: () => dash.moveTo(id, "once") }),
      moveToDashboard: () => ({ key: "moveToDashboard", label: "Move to Dashboard", onSelect: () => dash.moveTo(id, "main") }),
      archive: () => ({
        key: "archive",
        label: archive && archive.label !== byId.get(id)?.props.title ? `Hide ${archive.label}` : "Hide",
        hint: archive?.tab === "prep" ? "Its LeetCode and mock sections too. Chat stops logging here. Your history is kept." : "Chat stops logging here. Your history is kept.",
        danger: true,
        // Preparation's card stays while any of its sections' tools is on, so hiding it hides them too.
        onSelect: () => archive && [archive.tab, ...(archive.tab === "prep" ? SPECIALIST_TABS : [])].forEach((t) => dash.setArchived(t, true)),
      }),
      ungroup: () => ({ key: "ungroup", label: "Ungroup", hint: "Its trackers go back on the dashboard as cards", danger: true, onSelect: () => group && dash.ungroup(group.id) }),
    };
    const all = actions.map(action => items[action]());
    if (!hosted) return all;
    if (group) all.unshift({
      key: "takeOut",
      label: "Take out of group…",
      items: group.memberIds.map(m => ({
        key: m,
        label: titleOf(m),
        hint: "Back on the dashboard as its own card",
        onSelect: () => {
          const kept = takeOutOfGroup(group, m);
          if (kept) dash.editGroup(group.id, kept);
          else dash.ungroup(group.id);
        },
      })),
    });
    return simpleCardMenu(all);
  }

  function section(ids: string[], compact: boolean) {
    if (!ids.length) return null;
    if (!draft) return <div className="grid-2">{ids.map(id => cloneElement(byId.get(id)!, { compact }))}</div>;
    return (
      <DashboardEditGrid
        label={compact ? "Once in a while" : "Dashboard"}
        cards={ids.map(id => ({ id, title: byId.get(id)!.props.title, node: cloneElement(byId.get(id)!, { compact }) }))}
        menu={(id, index, move) => menu(id, compact, index, ids.length, move)}
        disabled={dash.saving}
        onReorder={dash.reorder}
      />
    );
  }

  const folded = section(once, true) ?? (draft && <p className="faint">Nothing here. A card&rsquo;s ⋯ menu can move it here.</p>);
  return (
    <GroupCardDataContext.Provider value={groupCardData}>
      {groupsFailed && !dash.orderFailed && <div role="alert">Couldn’t load your groups, so grouped cards show on their own. <button className="btn" onClick={() => window.location.reload()}>Retry</button></div>}
      {notice}
      {dash.orderFailed ? (
        <div role="alert">Couldn’t load your dashboard order. <button className="btn" onClick={() => window.location.reload()}>Retry</button></div>
      ) : draft ? (
        <DashboardEditBar dash={dash} onCreateGroup={() => setSheet({ members: [] })} hostActions={!!hosted} />
      ) : null}
      {draft && <span className="label">Dashboard</span>}
      {section(main, false) ?? (draft && <p className="faint">Nothing on your dashboard. Move cards here from Once in a while.</p>)}
      {folded && (
        <details key={draft ? "editing" : "browsing"} open={!!draft} className="card archived-acc once-acc">
          <summary>
            <span className="label">Once in a while ({once.length})</span>
            <IconChevron />
          </summary>
          <p>These trackers stay active in Chat, manual entry and connected integrations.</p>
          {folded}
        </details>
      )}
      {renderHidden((tab, also) => hiddenTrackerMenu(tab, shownGroups, to => dash.restoreTab(tab, to, also)), !!draft)}
      {!dash.orderFailed && !draft && !hosted && (
        <button className="btn" disabled={!ready || !dash.saved} onClick={() => dash.edit()}>Edit dashboard</button>
      )}
      {sheet && "stats" in sheet && (
        <CardStatsSheet
          card={sheet.stats}
          title={titleOf(sheet.stats)}
          preview={byId.get(sheet.stats) ?? null}
          picked={picks?.[sheet.stats]}
          name={names[sheet.stats]}
          builtIn={{
            title: builtIn.title(sheet.stats),
            label: key => builtIn.label(sheet.stats, key),
            unit: builtIn.unit(sheet.stats),
            values: key => builtIn.values(sheet.stats, key),
          }}
          onChange={keys => dash.setCardRows(sheet.stats, keys)}
          onRename={(part, name) => dash.setCardName(sheet.stats, part, name)}
          onReset={() => dash.resetCard(sheet.stats)}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet && !("stats" in sheet) && (
        <GroupSheet
          titleOf={titleOf}
          initial={sheet}
          available={[...new Set([...(sheet.group?.memberIds ?? []), ...free, ...membersOf(sheet.group?.id)])]}
          layout={{ order: dash.view?.order ?? dash.order ?? [], groups: shownGroups, customJournalIds }}
          onSave={async (values, { lines, unit }) => {
            let id = sheet.group?.id;
            if (id) dash.editGroup(id, values);
            else id = dash.createGroup(values);
            lines.forEach(({ card, part, name }) => dash.setCardName(card, part, name));
            if (unit !== undefined) dash.setCardName(groupCardId(id), { unit: true }, unit);
            return true;
          }}
          lineNames={draft?.homeCards ? { names, builtIn: builtIn.label, values: builtIn.values } : undefined}
          onUngroup={sheet.group ? async () => {
            dash.ungroup(sheet.group!.id);
            return true;
          } : undefined}
          onClose={() => setSheet(null)}
        />
      )}
    </GroupCardDataContext.Provider>
  );
}
