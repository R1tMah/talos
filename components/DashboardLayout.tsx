"use client";

import { cloneElement, isValidElement, useState, type ReactElement, type ReactNode } from "react";
import { dashboardSections } from "@/lib/dashboardSections";
import { customJournalOf } from "@/lib/customJournalCard";
import { groupableCard } from "@/lib/groupableCards";
import { useSeedGroups } from "@/lib/useSeedGroups";
import { groupIdOf } from "@/lib/groupIdOf";
import type { TrackerGroup } from "@/lib/trackerGroup";
import type { DashboardDraftState } from "@/lib/DashboardDraftState";
import { DashboardReorder } from "./DashboardReorder";
import { GroupSheet } from "./GroupSheet";
import { IconChevron } from "./Icons";

type CardProps = { title: string; icon: ReactNode; compact?: boolean };

type Sheet = { members: string[] } | { group: TrackerGroup };

/**
 * Home's cards in their two sections, and the edit mode that rearranges them. Every change while
 * editing goes to the draft (lib/useDashboardDraft.ts): Save writes all of it at once, Cancel drops it.
 */
export function DashboardLayout({ dash, daily, occasional, groups, groupsFailed, reloadGroups, customJournalIds, seed, ready, titleOf, archiveTabOf, renderHidden }: {
  dash: DashboardDraftState;
  daily: ReactNode[];
  occasional: ReactNode[];
  /** The saved groups, for the first-load grouping. What shows comes from `dash.view`. */
  groups: TrackerGroup[] | null;
  groupsFailed: boolean;
  reloadGroups: () => Promise<boolean>;
  /** Ids of the custom journals, each a card of its own. */
  customJournalIds: string[];
  /** What the first-load grouping waits for and uses (lib/seedGroups.ts). */
  seed: { ready: boolean; canHave: (card: string) => boolean };
  ready: boolean;
  titleOf: (card: string) => string;
  /** The tracker a card's Archive button archives, or null for a card that can't be archived. */
  archiveTabOf: (card: string) => { tab: string; label: string } | null;
  renderHidden: (restore: (tab: string) => void, editing: boolean) => ReactNode;
}) {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const seeding = useSeedGroups({ ready: seed.ready, order: dash.order, groups, customJournalIds, canHave: seed.canHave, replaceOrder: dash.replaceOrder, reloadGroups });
  const draft = dash.draft;
  const shownGroups = dash.view?.groups ?? groups ?? [];

  if ((!dash.order && !dash.orderFailed) || (!groups && !groupsFailed) || (!dash.orderFailed && !groupsFailed && seeding.pending)) return <div role="status">Loading dashboard…</div>;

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

  function joinGroup(from: string, onto: string) {
    const fromGroup = shownGroups.find(g => g.id === groupIdOf(from));
    const ontoGroup = shownGroups.find(g => g.id === groupIdOf(onto));
    const group = fromGroup ?? ontoGroup;
    const card = fromGroup ? onto : from;
    if (!group) return setSheet({ members: [onto, from] });
    dash.editGroup(group.id, { name: group.name, icon: group.icon, rows: group.rows, memberIds: [...group.memberIds, card] });
  }

  function section(ids: string[], compact: boolean) {
    const [label, destination] = compact ? ["Once in a while", "Dashboard"] : ["Dashboard", "Once in a while"];
    if (!ids.length) return null;
    if (!draft) return <div className="grid-2">{ids.map(id => cloneElement(byId.get(id)!, { compact }))}</div>;
    return (
      <DashboardReorder
        items={ids.map(id => {
          const { title, icon } = byId.get(id)!.props;
          const isGroup = groupIdOf(id) !== null;
          return { id, title, icon, isGroup, groupable: isGroup || groupable(id), archive: archiveTabOf(id)?.label };
        })}
        onGroup={joinGroup}
        onEditGroup={id => {
          const group = shownGroups.find(g => g.id === groupIdOf(id));
          if (group) setSheet({ group });
        }}
        label={label}
        destination={destination}
        onTransfer={id => dash.moveTo(id, compact ? "main" : "once")}
        onArchive={id => {
          const tab = archiveTabOf(id)?.tab;
          if (tab) dash.setArchived(tab, true);
        }}
        disabled={dash.saving}
        onChange={dash.reorder}
      />
    );
  }

  const folded = section(once, true);
  return (
    <>
      {groupsFailed && !dash.orderFailed && <div role="alert">Couldn’t load your groups, so grouped cards show on their own. <button className="btn" onClick={() => window.location.reload()}>Retry</button></div>}
      {dash.orderFailed ? (
        <div role="alert">Couldn’t load your dashboard order. <button className="btn" onClick={() => window.location.reload()}>Retry</button></div>
      ) : draft ? (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button className="btn btn-primary" disabled={dash.saving} onClick={() => void dash.done()}>{dash.saving ? "Saving…" : "Save"}</button>
            <button className="btn" disabled={dash.saving} onClick={dash.cancel}>Cancel</button>
            <button className="btn" disabled={dash.saving} onClick={dash.restoreDefaults}>Restore defaults</button>
            <button className="btn" disabled={dash.saving} onClick={() => setSheet({ members: [] })}>Create group</button>
          </div>
          {dash.error && <div role="alert">Couldn’t save your dashboard. Select Save to retry, or Cancel to go back.</div>}
        </>
      ) : (
        <button className="btn" disabled={!ready || !dash.saved} onClick={dash.edit}>Edit dashboard</button>
      )}
      {section(main, false)}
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
      {renderHidden(tab => dash.setArchived(tab, false), !!draft)}
      {sheet && (
        <GroupSheet
          titleOf={titleOf}
          initial={"group" in sheet ? { group: sheet.group, members: sheet.group.memberIds } : sheet}
          available={"group" in sheet ? [...sheet.group.memberIds, ...free, ...membersOf(sheet.group.id)] : [...free, ...membersOf()]}
          layout={{ order: dash.view?.order ?? dash.order ?? [], groups: shownGroups, customJournalIds }}
          onSave={async values => {
            if ("group" in sheet) dash.editGroup(sheet.group.id, values);
            else dash.createGroup(values);
            return true;
          }}
          onUngroup={"group" in sheet ? async () => {
            dash.ungroup(sheet.group.id);
            return true;
          } : undefined}
          onClose={() => setSheet(null)}
        />
      )}
    </>
  );
}
