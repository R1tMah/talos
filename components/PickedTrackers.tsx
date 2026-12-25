"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { listDragOffsets } from "@/lib/listDragOffsets";
import { moveDashboardCard } from "@/lib/moveDashboardCard";
import css from "./GroupSheet.module.css";

type Drag = {
  from: number;
  pointer: number;
  startY: number;
  listTop: number;
  rows: { top: number; height: number }[];
  gap: number;
  dy: number;
};

/**
 * The group's trackers in their switch order. A tracker moves by dragging its grip (touch: the
 * grip only, so the rest of the row still scrolls the sheet; mouse: anywhere on the row), or with
 * ↑/↓ on the grip and Alt+↑/↓ anywhere in its row. Its × takes it out.
 */
export function PickedTrackers({ members, titleOf, fromOf, onRemove, onReorder }: {
  members: string[];
  titleOf: (card: string) => string;
  /** The other group a picked tracker moves from, if any. */
  fromOf: (card: string) => string | null;
  onRemove: (card: string) => void;
  onReorder: (next: string[]) => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  const hint = useId();
  const [drag, setDrag] = useState<Drag | null>(null);
  const [announcement, announce] = useState("");
  const canMove = members.length > 1;
  const shown = drag && listDragOffsets(drag.rows, drag.from, drag.dy, drag.gap);

  // Escape drops the drag where it began. Capture runs first, so the sheet doesn't also close.
  useEffect(() => {
    if (!drag) return;
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setDrag(null);
    };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [drag]);

  function move(from: number, to: number, focus?: "grip" | "remove") {
    const next = moveDashboardCard(members, from, to);
    if (next === members) return;
    onReorder(next);
    announce(`${titleOf(members[from])} moved to position ${to + 1} of ${members.length}.`);
    // React moves the row's element, which can drop its focus on the way.
    if (focus) requestAnimationFrame(() => list.current?.children[to]?.querySelector<HTMLElement>(`[data-${focus}]`)?.focus());
  }

  function start(e: PointerEvent<HTMLLIElement>, from: number) {
    const el = list.current;
    const target = e.target as Element;
    if (drag || !el || !canMove || !e.isPrimary || e.button !== 0 || target.closest("[data-remove]")) return;
    if (e.pointerType !== "mouse" && !target.closest("[data-grip]")) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({
      from,
      pointer: e.pointerId,
      startY: e.clientY,
      listTop: el.getBoundingClientRect().top,
      rows: [...el.children].map((row) => {
        const box = row.getBoundingClientRect();
        return { top: box.top, height: box.height };
      }),
      gap: parseFloat(getComputedStyle(el).rowGap) || 0,
      dy: 0,
    });
  }

  function keys(e: KeyboardEvent, i: number, alone: boolean) {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!step || (!alone && !e.altKey)) return;
    e.preventDefault();
    e.stopPropagation();
    move(i, i + step, (e.target as Element).closest("[data-remove]") ? "remove" : "grip");
  }

  return (
    <>
      <ul className={css.picks} ref={list} aria-label="In the group" aria-describedby={canMove ? hint : undefined}
        data-dragging={drag ? "" : undefined}>
        {members.map((id, i) => (
          <li key={id} className={css.pick}
            data-lifted={drag?.from === i || undefined}
            style={shown ? { transform: `translateY(${shown.offsets[i]}px)` } : undefined}
            onPointerDown={(e) => start(e, i)}
            onPointerMove={(e) => {
              if (drag?.pointer !== e.pointerId || !list.current) return;
              const scrolled = list.current.getBoundingClientRect().top - drag.listTop;
              setDrag({ ...drag, dy: e.clientY - drag.startY - scrolled });
            }}
            onPointerUp={(e) => {
              if (drag?.pointer !== e.pointerId) return;
              setDrag(null);
              move(drag.from, listDragOffsets(drag.rows, drag.from, drag.dy, drag.gap).to);
            }}
            onPointerCancel={() => setDrag(null)}
            onLostPointerCapture={(e) => { if (drag?.pointer === e.pointerId) setDrag(null); }}
            onKeyDown={(e) => keys(e, i, false)}>
            <button type="button" className={css.pickGrip} data-grip="" data-no-swipe="" disabled={!canMove}
              aria-label={`Reorder ${titleOf(id)}, ${i + 1} of ${members.length}`}
              onKeyDown={(e) => keys(e, i, true)}>
              <span aria-hidden="true">⠿</span>
            </button>
            <span className={css.pickName}>
              {titleOf(id)}
              {fromOf(id) && <span className="cell-sub">from {fromOf(id)}</span>}
            </span>
            <button type="button" className={css.pickX} data-remove="" aria-label={`Remove ${titleOf(id)} from the group`} onClick={(e) => {
              // Its row goes, so focus stays in the list on the next one rather than falling to the page.
              const row = e.currentTarget.closest("li");
              (row?.nextElementSibling ?? row?.previousElementSibling)?.querySelector<HTMLElement>("[data-remove]")?.focus();
              onRemove(id);
            }}>
              <span aria-hidden="true">×</span>
            </button>
          </li>
        ))}
      </ul>
      {canMove && <span id={hint} className={css.status}>Drag a grip, or focus it and press the up or down arrow, to change the order.</span>}
      <span className={css.status} role="status">{announcement}</span>
    </>
  );
}
