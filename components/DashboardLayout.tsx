"use client";

import { cloneElement, isValidElement, useCallback, useState, type ReactElement, type ReactNode } from "react";
import { useDashboardOrder } from "@/lib/useDashboardOrder";
import { dashboardSections } from "@/lib/dashboardSections";
import { reorderDashboardSection } from "@/lib/reorderDashboardSection";
import { customJournalOf } from "@/lib/customJournalCard";
import { groupableCard } from "@/lib/groupableCards";
import { SEED_MARKER } from "@/lib/seedGroups";
import { useSeedGroups } from "@/lib/useSeedGroups";
import { groupIdOf } from "@/lib/groupIdOf";
import type { TrackerGroup } from "@/lib/trackerGroup";
import { useGroupActions } from "@/lib/useGroupActions";
import { DashboardReorder } from "./DashboardReorder";
import { GroupSheet } from "./GroupSheet";
import { IconChevron } from "./Icons";

type CardProps = { title: string; icon: ReactNode; compact?: boolean };

type Sheet = { members: string[] } | { group: TrackerGroup };

export function DashboardLayout({ daily, occasional, groups, groupsFailed, reloadGroups, customJournalIds, seed, ready, restoring, renderHidden }: {
  daily: ReactNode[];
  occasional: ReactNode[];
  groups: TrackerGroup[] | null;
  groupsFailed: boolean;
  reloadGroups: () => Promise<boolean>;
  /** Ids of the custom journals, each a card of its own. */
  customJournalIds: string[];
  /** What the first-load grouping waits for and uses (lib/seedGroups.ts). */
  seed: { ready: boolean; canHave: (card: string) => boolean };
  ready: boolean;
  restoring: boolean;
  renderHidden: (placeOnDashboard: (id: string, defaultsToOnce: boolean) => Promise<boolean>, disabled: boolean, editing: boolean) => ReactNode;
}) {
  const { order, failed, save, replace } = useDashboardOrder();
  const [draft, setDraft] = useState<string[] | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [groupFailed, setGroupFailed] = useState(false);
  // A group change is saved at once, like restoring a hidden tracker; an unsaved draft gets the same change.
  const commitOrder = useCallback((next: string[], change: (order: string[]) => string[]) => {
    replace(next);
    setDraft(current => current && change(current));
  }, [replace]);
  const actions = useGroupActions({ order, groups, customJournalIds, reload: reloadGroups, commitOrder });
  const seeding = useSeedGroups({ ready: seed.ready, order, groups, customJournalIds, canHave: seed.canHave, replaceOrder: replace, reloadGroups });
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  async function submit() {
    if (!draft || saving) return;
    setSaving(true);
    setSaveFailed(false);
    if (await save(draft)) setDraft(null);
    else setSaveFailed(true);
    setSaving(false);
  }

  if ((!order && !failed) || (!groups && !groupsFailed) || (!failed && !groupsFailed && seeding.pending)) return <div role="status">Loading dashboard…</div>;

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
  const { main, once, transfer } = dashboardSections(collect(daily), collect(occasional), draft ?? order ?? []);

  // Cards that could go in a group now: the ones on the dashboard, not already inside one.
  const free = [...byId.keys()].filter(id => groupableCard(id) || customJournalOf(id));

  async function joinGroup(from: string, onto: string) {
    const fromGroup = groups?.find(g => g.id === groupIdOf(from));
    const ontoGroup = groups?.find(g => g.id === groupIdOf(onto));
    const group = fromGroup ?? ontoGroup;
    const card = fromGroup ? onto : from;
    if (!group) return setSheet({ members: [onto, from] });
    setGroupFailed(false);
    if (!await actions.update(group, { name: group.name, icon: group.icon, rows: group.rows, memberIds: [...group.memberIds, card] })) setGroupFailed(true);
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
          return { id, title, icon, isGroup, groupable: isGroup || !!groupableCard(id) || !!customJournalOf(id) };
        })}
        onGroup={joinGroup}
        onEditGroup={id => {
          const group = groups?.find(g => g.id === groupIdOf(id));
          if (group) setSheet({ group });
        }}
        label={label}
        destination={destination}
        onTransfer={id => setDraft(transfer(id))}
        disabled={saving || restoring}
        onChange={next => setDraft(current => current && reorderDashboardSection(current, next))}
      />
    );
  }

  const folded = section(once, true);
  return (
    <>
      {groupsFailed && !failed && <div role="alert">Couldn’t load your groups, so grouped cards show on their own. <button className="btn" onClick={() => window.location.reload()}>Retry</button></div>}
      {failed ? (
        <div role="alert">Couldn’t load your dashboard order. <button className="btn" onClick={() => window.location.reload()}>Retry</button></div>
      ) : draft ? (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button className="btn btn-primary" disabled={saving || restoring} onClick={submit}>{saving ? "Saving…" : "Save"}</button>
            <button className="btn" disabled={saving || restoring} onClick={() => setDraft(null)}>Cancel</button>
            <button className="btn" disabled={saving || restoring} onClick={() => setDraft(current => (current ?? []).filter(id => id === SEED_MARKER))}>Restore defaults</button>
            <button className="btn" disabled={saving || restoring || !groups} onClick={() => setSheet({ members: [] })}>Create group</button>
          </div>
          {groupFailed && <div role="alert">Couldn’t change that group. Try again.</div>}
          {saveFailed && <div role="alert">Couldn’t save your dashboard. Select Save to retry.</div>}
        </>
      ) : (
        <button className="btn" disabled={!ready || !order || restoring} onClick={() => {
          setSaveFailed(false);
          setDraft(order);
        }}>Edit dashboard</button>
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
      {renderHidden(async (id, defaultsToOnce) => {
        if (!order || !draft || saving || restoring) return false;
        function moveToMain(ids: string[]) {
          const placement = dashboardSections(defaultsToOnce ? [] : [id], defaultsToOnce ? [id] : [], ids);
          return placement.main.includes(id) ? ids : placement.transfer(id);
        }
        const next = moveToMain(order);
        if (next !== order && !await save(next)) return false;
        setDraft(current => current && moveToMain(current));
        return true;
      }, saving || !order, !!draft)}
      {sheet && (
        <GroupSheet
          titleOf={id => byId.get(id)?.props.title ?? groupableCard(id)?.title ?? id}
          initial={"group" in sheet ? { group: sheet.group, members: sheet.group.memberIds } : sheet}
          available={"group" in sheet ? [...sheet.group.memberIds, ...free] : free}
          onSave={values => "group" in sheet ? actions.update(sheet.group, values) : actions.create(values)}
          onUngroup={"group" in sheet ? () => actions.ungroup(sheet.group) : undefined}
          onClose={() => setSheet(null)}
        />
      )}
    </>
  );
}
