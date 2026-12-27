"use client";

import { useId, useRef, useState, type PointerEvent } from "react";
import { CARD_NAME_LIMITS } from "@/lib/CARD_NAME_LIMITS";
import { moveDashboardCard } from "@/lib/moveDashboardCard";
import type { StatRef } from "@/lib/statRef";
import { NameField } from "./NameField";
import css from "./StatsPicker.module.css";

/** The stats one card can show: a single card passes one of these, a group one per member. */
export interface StatOptions {
  card: string;
  title: string;
  stats: readonly { key: string; label: string }[];
}

const id = (s: StatRef) => `${s.card}\n${s.key}`;

/**
 * Picks which stats a Home card shows and in what order. Controlled: `value` null means the
 * card's defaults (`defaults` is what they are), and "Back to defaults" hands back null. Shown
 * stats reorder by dragging the grip (mouse or touch) or with the arrow buttons; the checkboxes
 * show and hide. For a group, `lead` names the first stat as the card's big number, and the last
 * shown stat can't be hidden, since the card needs one. With `labels`, each shown stat that can be
 * renamed has a field for what its line says on the card; `onReset` then stands in for
 * onChange(null), so Back to defaults can put the names back too.
 */
export function StatsPicker({ options, value, defaults, onChange, lead, disabled, labels, onReset }: {
  options: StatOptions[];
  value: StatRef[] | null;
  defaults: StatRef[];
  onChange: (next: StatRef[] | null) => void;
  lead?: string;
  disabled?: boolean;
  labels?: {
    /**
     * The line's name and built-in label, or null when it can't be renamed. A line that shows one
     * pill per status or stage gives one per pill shown now, each with what it counts (`of`).
     */
    of: (s: StatRef) => { name: string; placeholder: string } | { of: string; name: string; placeholder: string }[] | null;
    onChange: (s: StatRef, name: string, of?: string) => void;
    renamed: boolean;
  };
  onReset?: () => void;
}) {
  const heading = useId();
  const list = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<{ from: number; to: number; pointer: number } | null>(null);
  const [announcement, announce] = useState("");
  const several = options.length > 1;
  const labelOf = (s: StatRef) => {
    const o = options.find((x) => x.card === s.card);
    const stat = o?.stats.find((x) => x.key === s.key)?.label ?? s.key;
    return several && o && o.title.toLowerCase() !== stat.toLowerCase() ? `${o.title}: ${stat}` : stat;
  };
  const known = (s: StatRef) => options.some((o) => o.card === s.card && o.stats.some((x) => x.key === s.key));
  const shown = (value ?? defaults).filter(known);
  const shownIds = new Set(shown.map(id));
  const keepsOne = !!lead && shown.length <= 1;

  function move(from: number, to: number) {
    const next = moveDashboardCard(shown.map(id), from, to);
    if (next.length !== shown.length || next.every((x, i) => x === id(shown[i]))) return;
    onChange(next.map((x) => shown.find((s) => id(s) === x)!));
    announce(`${labelOf(shown[from])} moved to position ${to + 1} of ${shown.length}.`);
  }

  function indexAt(y: number) {
    const items = [...(list.current?.children ?? [])];
    const i = items.findIndex((el) => {
      const box = el.getBoundingClientRect();
      return y < box.top + box.height / 2;
    });
    return i < 0 ? items.length - 1 : i;
  }

  function start(e: PointerEvent<HTMLElement>, from: number) {
    if (disabled || drag || !e.isPrimary || e.button !== 0 || shown.length < 2) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ from, to: from, pointer: e.pointerId });
  }

  return (
    <div className={css.picker}>
      <span className="label" id={heading}>Shown, in order</span>
      {shown.length === 0 && <span className="faint">Nothing shows under the big number.</span>}
      <ol className={css.list} ref={list} aria-labelledby={heading}>
        {shown.map((s, i) => {
          const name = labelOf(s);
          const rename = labels?.of(s);
          return (
            <li key={id(s)} className={css.item}
              data-source={drag?.from === i || undefined}
              data-target={drag && drag.to === i && drag.from !== i ? (drag.to < drag.from ? "before" : "after") : undefined}>
              <span className={css.grip} aria-hidden="true" title="Drag to reorder" data-no-swipe=""
                data-locked={disabled || shown.length < 2 || undefined}
                onPointerDown={(e) => start(e, i)}
                onPointerMove={(e) => {
                  if (drag?.pointer !== e.pointerId) return;
                  const to = indexAt(e.clientY);
                  if (to !== drag.to) setDrag({ ...drag, to });
                }}
                onPointerUp={(e) => {
                  if (drag?.pointer !== e.pointerId) return;
                  setDrag(null);
                  move(drag.from, drag.to);
                }}
                onPointerCancel={() => setDrag(null)}
                onLostPointerCapture={(e) => { if (drag?.pointer === e.pointerId) setDrag(null); }}>
                ⠿
              </span>
              <div className={css.body}>
                <label className={css.name}>
                  <input type="checkbox" checked disabled={disabled || keepsOne}
                    onChange={() => onChange(shown.filter((x) => id(x) !== id(s)))} />
                  <span>
                    {name}
                    {lead && i === 0 && <span className="cell-sub">{lead}</span>}
                  </span>
                </label>
                {rename && !Array.isArray(rename) && (
                  <NameField className={`input ${css.field}`} value={rename.name} placeholder={rename.placeholder}
                    maxLength={CARD_NAME_LIMITS.row} label={`What ${name} says on the card`} disabled={disabled}
                    onChange={(text) => labels!.onChange(s, text)} />
                )}
                {Array.isArray(rename) && rename.map((pill) => (
                  <NameField key={pill.of} className={`input ${css.field}`} value={pill.name} placeholder={pill.placeholder}
                    maxLength={CARD_NAME_LIMITS.row} label={`What ${pill.placeholder} says on the card`} disabled={disabled}
                    onChange={(text) => labels!.onChange(s, text, pill.of)} />
                ))}
              </div>
              {[-1, 1].map((step) => (
                <button key={step} type="button" className="btn btn-sm"
                  aria-label={`Move ${name} ${step < 0 ? "up" : "down"}`}
                  disabled={disabled || !shown[i + step]}
                  onClick={() => move(i, i + step)}>
                  {step < 0 ? "↑" : "↓"}
                </button>
              ))}
            </li>
          );
        })}
      </ol>

      {options.map((o) => {
        const hidden = o.stats.filter((x) => !shownIds.has(id({ card: o.card, key: x.key })));
        if (!hidden.length) return null;
        return (
          <fieldset key={o.card} className={css.more}>
            <legend className="label">{several ? `More from ${o.title}` : "More to show"}</legend>
            {hidden.map((x) => (
              <label key={x.key} className={css.name}>
                <input type="checkbox" checked={false} disabled={disabled}
                  onChange={() => onChange([...shown, { card: o.card, key: x.key }])} />
                <span>{x.label}</span>
              </label>
            ))}
          </fieldset>
        );
      })}

      {(value !== null || labels?.renamed) && (
        <button type="button" className="btn" disabled={disabled} onClick={() => (onReset ? onReset() : onChange(null))}>Back to defaults</button>
      )}
      <span className={css.status} role="status">{announcement}</span>
    </div>
  );
}
