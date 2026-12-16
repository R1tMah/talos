"use client";

import { isValidElement, useState, type ReactElement, type ReactNode } from "react";
import { useDashboardOrder } from "@/lib/useDashboardOrder";
import { orderedDashboardIds } from "@/lib/orderedDashboardIds";
import { reorderDashboardSection } from "@/lib/reorderDashboardSection";
import { DashboardReorder } from "./DashboardReorder";
import { IconChevron } from "./Icons";

export function DashboardLayout({ daily, occasional, ready }: {
  daily: ReactNode[];
  occasional: ReactNode[];
  ready: boolean;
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

  function section(cards: ReactNode[], label: string) {
    const byId = new Map<string, ReactElement<{ title: string; icon: ReactNode }>>();
    for (const card of cards) {
      if (isValidElement<{ title: string; icon: ReactNode }>(card) && card.key !== null) byId.set(card.key, card);
    }
    const ids = orderedDashboardIds([...byId.keys()], draft ?? order ?? []);
    if (!ids.length) return null;
    if (!draft) return <div className="grid-2">{ids.map(id => byId.get(id))}</div>;
    return (
      <DashboardReorder
        items={ids.map(id => {
          const { title, icon } = byId.get(id)!.props;
          return { id, title, icon };
        })}
        label={label}
        disabled={saving}
        onChange={next => setDraft(current => current && reorderDashboardSection(current, next))}
      />
    );
  }

  const folded = section(occasional, "Once in a while");
  return (
    <>
      {failed ? (
        <div role="alert">Couldn’t load your dashboard order. <button className="btn" onClick={() => window.location.reload()}>Retry</button></div>
      ) : draft ? (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button className="btn btn-primary" disabled={saving} onClick={submit}>{saving ? "Saving…" : "Save"}</button>
            <button className="btn" disabled={saving} onClick={() => setDraft(null)}>Cancel</button>
            <button className="btn" disabled={saving} onClick={() => setDraft([])}>Restore defaults</button>
          </div>
          {saveFailed && <div role="alert">Couldn’t save your dashboard. Select Save to retry.</div>}
        </>
      ) : (
        <button className="btn" disabled={!ready || !order} onClick={() => {
          setSaveFailed(false);
          setDraft(order);
        }}>Edit dashboard</button>
      )}
      {section(daily, "Dashboard")}
      {folded && (
        <details key={draft ? "editing" : "browsing"} open={!!draft} className="card archived-acc once-acc">
          <summary>
            <span className="label">Once in a while ({occasional.filter(isValidElement).length})</span>
            <IconChevron />
          </summary>
          {folded}
        </details>
      )}
    </>
  );
}
