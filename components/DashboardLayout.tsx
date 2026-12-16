"use client";

import { cloneElement, isValidElement, useState, type ReactElement, type ReactNode } from "react";
import { useDashboardOrder } from "@/lib/useDashboardOrder";
import { dashboardSections } from "@/lib/dashboardSections";
import { reorderDashboardSection } from "@/lib/reorderDashboardSection";
import { DashboardReorder } from "./DashboardReorder";
import { IconChevron } from "./Icons";

type CardProps = { title: string; icon: ReactNode; compact?: boolean };

export function DashboardLayout({ daily, occasional, ready, restoring, renderHidden }: {
  daily: ReactNode[];
  occasional: ReactNode[];
  ready: boolean;
  restoring: boolean;
  renderHidden: (placeOnDashboard: (id: string, defaultsToOnce: boolean) => Promise<boolean>, disabled: boolean, editing: boolean) => ReactNode;
}) {
  const { order, failed, save } = useDashboardOrder();
  const [draft, setDraft] = useState<string[] | null>(null);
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

  if (!order && !failed) return <div role="status">Loading dashboard…</div>;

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

  function section(ids: string[], compact: boolean) {
    const [label, destination] = compact ? ["Once in a while", "Dashboard"] : ["Dashboard", "Once in a while"];
    if (!ids.length) return null;
    if (!draft) return <div className="grid-2">{ids.map(id => cloneElement(byId.get(id)!, { compact }))}</div>;
    return (
      <DashboardReorder
        items={ids.map(id => {
          const { title, icon } = byId.get(id)!.props;
          return { id, title, icon };
        })}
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
      {failed ? (
        <div role="alert">Couldn’t load your dashboard order. <button className="btn" onClick={() => window.location.reload()}>Retry</button></div>
      ) : draft ? (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button className="btn btn-primary" disabled={saving || restoring} onClick={submit}>{saving ? "Saving…" : "Save"}</button>
            <button className="btn" disabled={saving || restoring} onClick={() => setDraft(null)}>Cancel</button>
            <button className="btn" disabled={saving || restoring} onClick={() => setDraft([])}>Restore defaults</button>
          </div>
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
    </>
  );
}
