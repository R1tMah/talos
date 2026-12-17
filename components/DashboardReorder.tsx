import { useEffect, useRef, useState, type PointerEvent } from "react";
import { moveDashboardCard } from "@/lib/moveDashboardCard";
import css from "./DashboardReorder.module.css";

export interface ReorderItem {
  id: string;
  title: string;
  icon: React.ReactNode;
  /** Can join a custom group (and be dropped onto one). */
  groupable: boolean;
  isGroup: boolean;
  /** The tracker archiving this card archives (its label), when it can be archived. */
  archive?: string;
}

type Over = { index: number; intent: "group" | "reorder" } | null;

interface Props {
  items: ReorderItem[];
  onChange: (ids: string[]) => void;
  disabled: boolean;
  label: string;
  destination: string;
  onTransfer: (id: string) => void;
  /** A card dropped on the middle of another: `from` joins `onto` (or they start a group). */
  onGroup: (from: string, onto: string) => void;
  onEditGroup: (id: string) => void;
  onArchive: (id: string) => void;
}

export function DashboardReorder({ items, onChange, disabled, label, destination, onTransfer, onGroup, onEditGroup, onArchive }: Props) {
  const grid = useRef<HTMLDivElement>(null);
  const [announcement, announce] = useState("");
  const [drag, setDrag] = useState<{ id: string; pointer: number } | null>(null);
  const point = useRef({ x: 0, y: 0 });
  const moved = useRef(false);
  const [over, setOver] = useState<Over>(null);
  const locked = disabled || items.length < 2;

  // The middle of a card groups, its edges reorder: two groups never nest, so they only reorder.
  function target(x: number, y: number, from: string | undefined): Over {
    const card = document.elementFromPoint(x, y)?.closest("[data-position]");
    if (!card || card.parentElement !== grid.current) return null;
    const index = Number(card.getAttribute("data-position"));
    const box = card.getBoundingClientRect();
    const source = items.find(item => item.id === from);
    const onto = items[index];
    const middle = Math.abs(x - (box.left + box.width / 2)) < box.width / 4 && Math.abs(y - (box.top + box.height / 2)) < box.height / 4;
    const joins = !!source && source.groupable && onto.groupable && source.id !== onto.id && !(source.isGroup && onto.isGroup);
    return { index, intent: middle && joins ? "group" : "reorder" };
  }

  useEffect(() => {
    if (!drag || locked) return;
    let frame: number;
    function tick() {
      const { x, y } = point.current;
      const edge = Math.min(36, innerHeight / 10);
      const delta = y < edge ? y - edge : Math.max(0, y - innerHeight + edge);
      if (moved.current && delta) window.scrollBy(0, Math.sign(delta) * Math.min(14, Math.ceil(Math.abs(delta) / 6)));
      const next = target(x, y, drag!.id);
      setOver(prev => prev?.index === next?.index && prev?.intent === next?.intent ? prev : next);
      frame = requestAnimationFrame(tick);
    }
    function cancel() { setDrag(null); }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") cancel();
    }
    frame = requestAnimationFrame(tick);
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", cancel);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", cancel);
    };
  }, [drag, locked]);

  function move(from: number, to: number) {
    const ids = items.map(item => item.id);
    const next = moveDashboardCard(ids, from, to);
    if (locked || next === ids) return;
    onChange(next);
    announce(`${items[from].title} moved to position ${to + 1} of ${items.length} in ${label}.`);
  }

  function start(event: PointerEvent<HTMLElement>, id: string) {
    if (locked || drag || !event.isPrimary || event.button !== 0) return;
    moved.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
    point.current = { x: event.clientX, y: event.clientY };
    setOver(null);
    setDrag({ id, pointer: event.pointerId });
  }

  return (
    <>
      <div className="grid-2" role="list" aria-label={label} ref={grid}>
        {items.map(({ id, title, icon, isGroup, archive }, index) => (
          <div key={id} className={`card ${css.item}`} role="listitem" data-position={index}
            data-source={drag?.id === id}
            data-target={drag && over?.index === index && over.intent !== "reorder" ? "group" : drag && over?.index === index && drag.id !== id ? "reorder" : undefined}
            data-side={drag && over?.index === index ? (index < items.findIndex(item => item.id === drag.id) ? "before" : "after") : undefined}
            onPointerDown={event => {
              const element = event.target as Element;
              if (element.closest("button")) return;
              if (event.pointerType !== "mouse" && !element.closest("[data-grip]")) return;
              start(event, id);
            }}
            onPointerMove={event => {
              if (drag?.pointer !== event.pointerId) return;
              if (!moved.current && Math.hypot(event.clientX - point.current.x, event.clientY - point.current.y) < 5) return;
              moved.current = true;
              point.current = { x: event.clientX, y: event.clientY };
            }}
            onPointerUp={event => {
              if (drag?.pointer !== event.pointerId) return;
              setDrag(null);
              const drop = target(event.clientX, event.clientY, id);
              if (!drop) return;
              if (drop.intent === "group") onGroup(id, items[drop.index].id);
              else move(index, drop.index);
            }}
            onLostPointerCapture={event => {
              if (drag?.pointer === event.pointerId) setDrag(null);
            }}
            onPointerCancel={() => setDrag(null)}>
            <div className={css.heading}>
              <span aria-hidden="true">{icon}</span>
              <span aria-hidden="true" className={locked ? undefined : css.handle}
                title="Drag to reorder"
                data-grip="" data-no-swipe="">
                {!locked && "⠿"}
              </span>
            </div>
            <strong>{title}</strong>
            {isGroup && <span className="faint" style={{ fontSize: "var(--t-xs)" }}>Group</span>}
            <div className={css.actions}>
              {[-1, 1].map(step => (
                <button type="button" key={step} className="btn"
                  aria-label={`Move ${title} ${step < 0 ? "earlier" : "later"}`}
                  disabled={locked}
                  aria-disabled={!items[index + step] || !!drag}
                  onClick={() => { if (!drag) move(index, index + step); }}>
                  {step < 0 ? "←" : "→"}
                </button>
              ))}
              {isGroup && (
                <button type="button" className="btn" disabled={disabled || !!drag}
                  aria-label={`Edit group ${title}`} onClick={() => onEditGroup(id)}>
                  Edit group
                </button>
              )}
              <button type="button" className="btn" disabled={disabled || !!drag}
                aria-label={`Move ${title} to ${destination}`}
                onClick={() => onTransfer(id)}>
                Move to {destination}
              </button>
              {archive && (
                <button type="button" className="btn" disabled={disabled || !!drag}
                  aria-label={`Archive ${archive}`} onClick={() => onArchive(id)}>
                  Archive
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      <span className={css.status} role="status">{announcement}</span>
    </>
  );
}
