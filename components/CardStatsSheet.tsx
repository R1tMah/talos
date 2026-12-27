"use client";

import { useId, type ReactNode } from "react";
import { Sheet } from "./FormSheet";
import { LineNames } from "./LineNames";
import { NameField } from "./NameField";
import { StatsPicker } from "./StatsPicker";
import { UnitNameField } from "./UnitNameField";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { CARD_NAME_LIMITS } from "@/lib/CARD_NAME_LIMITS";
import type { CardPart } from "@/lib/CardPart";
import type { CardName } from "@/lib/cardNames";
import { customJournalOf } from "@/lib/customJournalCard";
import { cardDef } from "@/lib/homeCards";
import { JOURNAL_ROWS } from "@/lib/journalRows";
import { nameableParts } from "@/lib/nameableParts";
import { cardRowsOffered } from "@/lib/prep/cardRowsOffered";
import { useIsOwner } from "@/lib/useIsOwner";
import css from "./DashboardEdit.module.css";

/**
 * Which stats one card shows under its big number, and what the card, its unit and its lines are
 * called on Home, picked while editing the dashboard: the same picker as Settings > Dashboard cards,
 * but each change goes to the edit's draft (Done saves it), and the preview is the card itself, live.
 * An empty name field means the built-in text, which its placeholder shows. A card with no picks
 * gets only its names: a custom journal's keeps the journal's own name, so just its unit and lines.
 */
export function CardStatsSheet({ card, title, preview, picked, name, builtIn, onChange, onRename, onReset, onClose }: {
  card: string;
  title: string;
  preview: ReactNode;
  /** The card's picks in the draft, or undefined for its defaults. */
  picked: string[] | undefined;
  /** What the card is renamed to in the draft. */
  name: CardName | undefined;
  /** What the card and its parts say when not renamed; `unit` is undefined while the card shows none. */
  builtIn: {
    title: string;
    label: (key: string) => string | undefined;
    unit: { unit: string; counted: boolean } | undefined;
    values: (key: string) => { of: string; label: string }[];
  };
  onChange: (keys: string[] | null) => void;
  onRename: (part: CardPart, name: string) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const def = cardDef(card);
  const stats = cardRowsOffered(card, useArchivedTabs().archived, useIsOwner());
  const field = useId();
  const parts = nameableParts(card);
  const byValue = new Set(def?.rows.filter(r => r.namedByValue).map(r => r.key));
  // A custom journal's card always shows the same lines; another card with no picks shows all of its own.
  const lineKeys = customJournalOf(card) ? JOURNAL_ROWS.filter(r => r.on).map(r => r.key) : parts?.rows.filter(key => builtIn.label(key) !== undefined) ?? [];
  const unit = builtIn.unit && (
    <UnitNameField value={name?.unit ?? ""} builtIn={builtIn.unit} onChange={text => onRename({ unit: true }, text)} />
  );
  return (
    <Sheet title={def ? `${title}: stats` : title} onClose={onClose}>
      <div className={css.preview} inert>{preview}</div>
      {parts?.title && (
        <div className="field">
          <label className="label" htmlFor={field}>Card name</label>
          <NameField id={field} value={name?.title ?? ""} placeholder={builtIn.title} maxLength={CARD_NAME_LIMITS.title}
            onChange={text => onRename(null, text)} />
        </div>
      )}
      {unit}
      {def ? (
        <StatsPicker
          options={[{ card, title, stats }]}
          value={picked ? picked.map(key => ({ card, key })) : null}
          defaults={stats.filter(r => r.on).map(r => ({ card, key: r.key }))}
          onChange={next => onChange(next ? next.map(s => s.key) : null)}
          labels={{
            of: s => byValue.has(s.key)
              ? builtIn.values(s.key).map(v => ({ of: v.of, name: name?.values?.[s.key]?.[v.of] ?? "", placeholder: v.label }))
              : {
                name: name?.rows?.[s.key] ?? "",
                placeholder: builtIn.label(s.key) ?? stats.find(r => r.key === s.key)?.label ?? s.key,
              },
            onChange: (s, text, of) => onRename(of === undefined ? s.key : { row: s.key, of }, text),
            renamed: !!name,
          }}
          onReset={onReset} />
      ) : (
        <LineNames keys={lineKeys} name={name} label={builtIn.label} onRename={onRename} />
      )}
      {!def && name && <button type="button" className="btn" onClick={onReset}>Back to defaults</button>}
      <div className="sheet-actions">
        <button type="button" className="btn btn-primary" onClick={onClose}>Back to editing</button>
      </div>
    </Sheet>
  );
}
