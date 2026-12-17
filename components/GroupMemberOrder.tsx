"use client";

import { useRef, useState, type PointerEvent } from "react";
import { moveDashboardCard } from "@/lib/moveDashboardCard";
import css from "./GroupSheet.module.css";

/**
 * A group's members in their switch order. They reorder by dragging the grip (mouse or touch; it
 * takes no page swipe or scroll) or with ↑/↓, and each can be taken out of the group.
 */
export function GroupMemberOrder({ members, titleOf, onChange, labelId }: {
  members: string[];
  titleOf: (card: string) => string;
  onChange: (next: string[]) => void;
  labelId: string;
}) {
  const list = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<{ from: number; to: number; pointer: number } | null>(null);
  const [announcement, announce] = useState("");

  function move(from: number, to: number, step?: number) {
    const next = moveDashboardCard(members, from, to);
    if (next === members) return;
    onChange(next);
    announce(`${titleOf(members[from])} moved to position ${to + 1} of ${members.length}.`);
    // Focus follows the tracker to its new row; at the end its button disables, so the other one takes it.
    if (step) requestAnimationFrame(() => {
      const buttons = list.current?.children[to]?.querySelectorAll<HTMLButtonElement>("button");
      const same = buttons?.[step < 0 ? 0 : 1];
      (same && !same.disabled ? same : buttons?.[step < 0 ? 1 : 0])?.focus();
    });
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
    if (drag || !e.isPrimary || e.button !== 0 || members.length < 2) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ from, to: from, pointer: e.pointerId });
  }

  return (
    <>
      <ol className={css.list} ref={list} aria-labelledby={labelId}>
        {members.map((id, i) => (
          <li key={id} className={css.item}
            data-source={drag?.from === i || undefined}
            data-target={drag && drag.to === i && drag.from !== i ? (drag.to < drag.from ? "before" : "after") : undefined}>
            <span className={css.grip} aria-hidden="true" title="Drag to reorder" data-no-swipe=""
              data-locked={members.length < 2 || undefined}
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
            <strong className={css.name}>{titleOf(id)}</strong>
            {[-1, 1].map((step) => (
              <button key={step} type="button" className="btn btn-sm"
                aria-label={`Move ${titleOf(id)} ${step < 0 ? "earlier" : "later"}`}
                disabled={!members[i + step]}
                onClick={() => move(i, i + step, step)}>
                {step < 0 ? "↑" : "↓"}
              </button>
            ))}
            <button type="button" className="btn btn-sm" aria-label={`Remove ${titleOf(id)} from the group`}
              onClick={() => onChange(members.filter((m) => m !== id))}>Remove</button>
          </li>
        ))}
      </ol>
      <span className={css.status} role="status">{announcement}</span>
    </>
  );
}
