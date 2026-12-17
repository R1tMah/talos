"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { CardMenuItem } from "@/lib/CardMenuItem";
import { moveDashboardCard } from "@/lib/moveDashboardCard";
import { CardMenu } from "./CardMenu";
import css from "./DashboardEdit.module.css";

export interface EditCard {
  id: string;
  title: string;
  /** The card exactly as Home shows it. */
  node: ReactNode;
}

/**
 * One section's cards while editing the dashboard: each looks as it does on Home, with a drag
 * handle and a ⋯ menu over it, and doesn't open its screen. A card moves by dragging its handle
 * (mouse or touch; with a mouse, anywhere on the card), by the arrow keys on a focused handle, or
 * with Move earlier / Move later in its menu, which `menu` builds from the `move` it's handed.
 */
export function DashboardEditGrid({ label, cards, menu, onReorder, disabled }: {
  label: string;
  cards: EditCard[];
  menu: (id: string, index: number, move: (to: number) => void) => CardMenuItem[];
  onReorder: (ids: string[]) => void;
  disabled: boolean;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const [announcement, announce] = useState("");
  const [drag, setDrag] = useState<{ id: string; pointer: number } | null>(null);
  const start = useRef({ x: 0, y: 0, scroll: 0 });
  const point = useRef({ x: 0, y: 0 });
  const moved = useRef(false);
  const overRef = useRef<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const locked = disabled || cards.length < 2;
  const from = drag ? cards.findIndex(card => card.id === drag.id) : -1;

  // The card under the pointer. Over a gap between cards the last one stays the target; off the grid there's none.
  // The dragged card itself, which follows the pointer, is looked through.
  function target(x: number, y: number, last: number | null, dragged: Element | null | undefined) {
    const hit = document.elementsFromPoint(x, y).find(element => !dragged?.contains(element));
    if (!hit || !grid.current?.contains(hit)) return null;
    const card = hit.closest("[data-position]");
    return card && card.parentElement === grid.current ? Number(card.getAttribute("data-position")) : last;
  }

  useEffect(() => {
    if (!drag || locked) return;
    const dragged = grid.current?.querySelector<HTMLElement>(`[data-position="${from}"]`);
    let frame: number;
    function tick() {
      const { x, y } = point.current;
      const edge = Math.min(36, innerHeight / 10);
      const delta = y < edge ? y - edge : Math.max(0, y - innerHeight + edge);
      if (moved.current && delta) window.scrollBy(0, Math.sign(delta) * Math.min(14, Math.ceil(Math.abs(delta) / 6)));
      if (moved.current && dragged) {
        dragged.style.transform = `translate(${x - start.current.x}px, ${y - start.current.y + scrollY - start.current.scroll}px)`;
        const next = target(x, y, overRef.current, dragged);
        overRef.current = next;
        setOver(next);
      }
      frame = requestAnimationFrame(tick);
    }
    function cancel() { setDrag(null); }
    function escape(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") cancel();
    }
    frame = requestAnimationFrame(tick);
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", cancel);
    return () => {
      cancelAnimationFrame(frame);
      if (dragged) dragged.style.transform = "";
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", cancel);
    };
  }, [drag, locked, from]);

  function move(at: number, to: number) {
    const ids = cards.map(card => card.id);
    const next = moveDashboardCard(ids, at, to);
    if (locked || next === ids) return;
    onReorder(next);
    announce(`${cards[at].title} moved to position ${to + 1} of ${cards.length} in ${label}.`);
  }

  function begin(event: PointerEvent<HTMLElement>, id: string) {
    if (locked || drag || !event.isPrimary || event.button !== 0) return;
    moved.current = false;
    overRef.current = null;
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { x: event.clientX, y: event.clientY, scroll: scrollY };
    point.current = { x: event.clientX, y: event.clientY };
    setOver(null);
    setDrag({ id, pointer: event.pointerId });
  }

  function arrows(event: KeyboardEvent, index: number) {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    move(index, index + step);
  }

  const dropAt = drag && over !== from ? over : null;
  return (
    <>
      <div className="grid-2" role="list" aria-label={label} ref={grid}>
        {cards.map(({ id, title, node }, index) => (
          <div key={id} role="listitem" className={css.item} data-position={index}
            data-dragging={drag?.id === id || undefined}
            data-drop={dropAt === index ? (index < from ? "before" : "after") : undefined}
            onPointerDown={event => {
              const element = event.target as Element;
              if (element.closest("button:not([data-grip])")) return;
              if (event.pointerType !== "mouse" && !element.closest("[data-grip]")) return;
              begin(event, id);
            }}
            onPointerMove={event => {
              if (drag?.pointer !== event.pointerId) return;
              if (!moved.current && Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) < 5) return;
              moved.current = true;
              point.current = { x: event.clientX, y: event.clientY };
            }}
            onPointerUp={event => {
              if (drag?.pointer !== event.pointerId) return;
              const to = moved.current ? overRef.current : null;
              setDrag(null);
              if (to !== null) move(index, to);
            }}
            onLostPointerCapture={event => {
              if (drag?.pointer === event.pointerId) setDrag(null);
            }}
            onPointerCancel={() => setDrag(null)}
            // A card is a link on Home; while editing it stays put.
            onClickCapture={event => {
              if (!(event.target as Element).closest("button")) event.preventDefault();
            }}>
            <div className={css.card} inert>{node}</div>
            <div className={css.chromeBar}>
              <button type="button" className={`${css.chrome} ${css.grip}`} data-grip="" data-no-swipe=""
                aria-label={`Reorder ${title}, position ${index + 1} of ${cards.length}. Arrow keys move it.`}
                disabled={locked}
                onKeyDown={event => arrows(event, index)}>
                <span aria-hidden="true">⠿</span>
              </button>
              <CardMenu title={title} disabled={disabled || !!drag} items={menu(id, index, to => move(index, to))} />
            </div>
          </div>
        ))}
      </div>
      <span className={css.status} role="status">{announcement}</span>
    </>
  );
}
