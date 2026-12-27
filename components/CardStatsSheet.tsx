"use client";

import { useId, type ReactNode } from "react";
import { Sheet } from "./FormSheet";
import { NameField } from "./NameField";
import { StatsPicker } from "./StatsPicker";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { CARD_NAME_LIMITS } from "@/lib/CARD_NAME_LIMITS";
import type { CardName } from "@/lib/cardNames";
import { cardDef } from "@/lib/homeCards";
import { cardRowsOffered } from "@/lib/prep/cardRowsOffered";
import { useIsOwner } from "@/lib/useIsOwner";
import css from "./DashboardEdit.module.css";

/**
 * Which stats one card shows under its big number, and what the card and its lines are called on
 * Home, picked while editing the dashboard: the same picker as Settings > Dashboard cards, but each
 * change goes to the edit's draft (Done saves it), and the preview is the card itself, live.
 * An empty name field means the built-in text, which its placeholder shows.
 */
export function CardStatsSheet({ card, title, preview, picked, name, builtIn, onChange, onRename, onReset, onClose }: {
  card: string;
  title: string;
  preview: ReactNode;
  /** The card's picks in the draft, or undefined for its defaults. */
  picked: string[] | undefined;
  /** What the card is renamed to in the draft. */
  name: CardName | undefined;
  /** What the card and its lines say when not renamed. */
  builtIn: { title: string; label: (key: string) => string | undefined };
  onChange: (keys: string[] | null) => void;
  /** `row` null renames the card's title. */
  onRename: (row: string | null, name: string) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const def = cardDef(card);
  const stats = cardRowsOffered(card, useArchivedTabs().archived, useIsOwner());
  const field = useId();
  if (!def) return null;
  const fixed = new Set(def.rows.filter(r => r.namedByValue).map(r => r.key));
  return (
    <Sheet title={`${title}: stats`} onClose={onClose}>
      <div className={css.preview} inert>{preview}</div>
      <div className="field">
        <label className="label" htmlFor={field}>Card name</label>
        <NameField id={field} value={name?.title ?? ""} placeholder={builtIn.title} maxLength={CARD_NAME_LIMITS.title}
          onChange={text => onRename(null, text)} />
      </div>
      <StatsPicker
        options={[{ card, title, stats }]}
        value={picked ? picked.map(key => ({ card, key })) : null}
        defaults={stats.filter(r => r.on).map(r => ({ card, key: r.key }))}
        onChange={next => onChange(next ? next.map(s => s.key) : null)}
        labels={{
          of: s => fixed.has(s.key) ? null : {
            name: name?.rows?.[s.key] ?? "",
            placeholder: builtIn.label(s.key) ?? stats.find(r => r.key === s.key)?.label ?? s.key,
          },
          onChange: (s, text) => onRename(s.key, text),
          renamed: !!name,
        }}
        onReset={onReset} />
      <div className="sheet-actions">
        <button type="button" className="btn btn-primary" onClick={onClose}>Back to editing</button>
      </div>
    </Sheet>
  );
}
