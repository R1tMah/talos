import { useEffect, useRef, useState, type PointerEvent } from "react";
import { moveDashboardCard } from "@/lib/moveDashboardCard";
import css from "./DashboardReorder.module.css";

interface Props {
  items: { id: string; title: string; icon: React.ReactNode }[];
  onChange: (ids: string[]) => void;
  disabled: boolean;
  label: string;
  destination: string;
  onTransfer: (id: string) => void;
}

export function DashboardReorder({ items, onChange, disabled, label, destination, onTransfer }: Props) {
  const grid = useRef<HTMLDivElement>(null);
  const [announcement, announce] = useState("");
  const [drag, setDrag] = useState<{ id: string; pointer: number } | null>(null);
  const point = useRef({ x: 0, y: 0 });
  const moved = useRef(false);
  const [over, setOver] = useState(-1);
  const locked = disabled || items.length < 2;

  function target(x: number, y: number) {
    const card = document.elementFromPoint(x, y)?.closest("[data-position]");
    return card && card.parentElement === grid.current ? Number(card.getAttribute("data-position")) : -1;
  }

  useEffect(() => {
    if (!drag || locked) return;
    let frame: number;
    function tick() {
      const { x, y } = point.current;
      const edge = Math.min(36, innerHeight / 10);
      const delta = y < edge ? y - edge : Math.max(0, y - innerHeight + edge);
      if (moved.current && delta) window.scrollBy(0, Math.sign(delta) * Math.min(14, Math.ceil(Math.abs(delta) / 6)));
      setOver(target(x, y));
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
    setOver(-1);
    setDrag({ id, pointer: event.pointerId });
  }

  return (
    <>
      <div className="grid-2" role="list" aria-label={label} ref={grid}>
        {items.map(({ id, title, icon }, index) => (
          <div key={id} className={`card ${css.item}`} role="listitem" data-position={index}
            data-source={drag?.id === id} data-target={!!drag && over === index}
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
              move(index, target(event.clientX, event.clientY));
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
              <button type="button" className="btn" disabled={disabled || !!drag}
                aria-label={`Move ${title} to ${destination}`}
                onClick={() => onTransfer(id)}>
                Move to {destination}
              </button>
            </div>
          </div>
        ))}
      </div>
      <span className={css.status} role="status">{announcement}</span>
    </>
  );
}
