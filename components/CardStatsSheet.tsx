"use client";

import type { ReactNode } from "react";
import { Sheet } from "./FormSheet";
import { StatsPicker } from "./StatsPicker";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { cardDef } from "@/lib/homeCards";
import { cardRowsOffered } from "@/lib/prep/cardRowsOffered";
import { useIsOwner } from "@/lib/useIsOwner";
import css from "./DashboardEdit.module.css";

/**
 * Which stats one card shows under its big number, picked while editing the dashboard: the same
 * picker as Settings > Dashboard cards, but each change goes to the edit's draft (Done saves it),
 * and the preview is the card itself, live.
 */
export function CardStatsSheet({ card, title, preview, picked, onChange, onClose }: {
  card: string;
  title: string;
  preview: ReactNode;
  /** The card's picks in the draft, or undefined for its defaults. */
  picked: string[] | undefined;
  onChange: (keys: string[] | null) => void;
  onClose: () => void;
}) {
  const def = cardDef(card);
  const stats = cardRowsOffered(card, useArchivedTabs().archived, useIsOwner());
  if (!def) return null;
  return (
    <Sheet title={`${title}: stats`} onClose={onClose}>
      <div className={css.preview} inert>{preview}</div>
      <StatsPicker
        options={[{ card, title, stats }]}
        value={picked ? picked.map(key => ({ card, key })) : null}
        defaults={stats.filter(r => r.on).map(r => ({ card, key: r.key }))}
        onChange={next => onChange(next ? next.map(s => s.key) : null)} />
      <div className="sheet-actions">
        <button type="button" className="btn btn-primary" onClick={onClose}>Back to editing</button>
      </div>
    </Sheet>
  );
}
