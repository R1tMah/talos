"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { CardMenuItem } from "@/lib/CardMenuItem";
import css from "./DashboardEdit.module.css";

const WIDTH = 248;

/**
 * A card's ⋯ button and the menu it opens. An item with `items` opens a second list in place (Add
 * to group → which group), with a way back. Arrow keys, Home and End move between items; Escape,
 * Tab, a click outside or picking an item closes it, and focus goes back to the ⋯ button.
 */
export function CardMenu({ title, items, disabled }: { title: string; items: CardMenuItem[]; disabled?: boolean }) {
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [sub, setSub] = useState<CardMenuItem | null>(null);
  const [place, setPlace] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const shown = sub ? [{ key: "back", label: "Back" }, ...(sub.items ?? [])] : items;

  function close(refocus = true) {
    setOpen(false);
    setSub(null);
    if (refocus) button.current?.focus();
  }

  // Fixed to the viewport beside the button, kept inside it, so a card in either column of a
  // phone's grid gets a menu that fits; it flips above the button when there's no room below.
  useLayoutEffect(() => {
    if (!open) return;
    function measure() {
      const box = button.current?.getBoundingClientRect();
      if (!box) return;
      const width = Math.min(WIDTH, innerWidth - 16);
      const left = Math.max(8, Math.min(box.right - width, innerWidth - width - 8));
      const height = menu.current?.offsetHeight ?? 0;
      setPlace(box.bottom + 4 + height > innerHeight - 8 && box.top > innerHeight - box.bottom
        ? { left, bottom: innerHeight - box.top + 4 }
        : { left, top: box.bottom + 4 });
    }
    measure();
    addEventListener("resize", measure);
    addEventListener("scroll", measure, true);
    return () => {
      removeEventListener("resize", measure);
      removeEventListener("scroll", measure, true);
    };
  }, [open, sub]);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    function outside(event: PointerEvent) {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !button.current?.contains(target)) close(false);
    }
    addEventListener("pointerdown", outside, true);
    return () => removeEventListener("pointerdown", outside, true);
  }, [open, sub]);

  function keys(event: React.KeyboardEvent) {
    const all = [...(menu.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => all[(i + all.length) % all.length]?.focus();
    if (event.key === "ArrowDown") go(at + 1);
    else if (event.key === "ArrowUp") go(at < 0 ? -1 : at - 1);
    else if (event.key === "Home") go(0);
    else if (event.key === "End") go(-1);
    else if (event.key === "Escape") {
      // The sheet behind and the edit session don't also hear it.
      event.stopPropagation();
      if (sub) setSub(null);
      else close();
    } else if (event.key === "Tab") return close(false);
    else return;
    event.preventDefault();
  }

  return (
    <>
      <button ref={button} type="button" className={css.chrome} data-no-swipe=""
        aria-label={`Options for ${title}`} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
        disabled={disabled}
        onClick={() => (open ? close() : setOpen(true))}>
        <span aria-hidden="true">⋯</span>
      </button>
      {open && (
        <div ref={menu} id={id} role="menu" aria-label={sub ? sub.label : `Options for ${title}`} className={css.menu} data-no-swipe=""
          style={{ width: Math.min(WIDTH, innerWidth - 16), visibility: place ? undefined : "hidden", ...place }}
          onKeyDown={keys}>
          {shown.map(item => (
            <button key={item.key} type="button" role="menuitem" tabIndex={-1}
              className={item.danger ? `${css.menuItem} ${css.danger}` : css.menuItem}
              aria-haspopup={item.items ? "menu" : undefined}
              onClick={() => {
                if (item.key === "back" && sub) return setSub(null);
                if (item.items) return setSub(item);
                close();
                item.onSelect?.();
              }}>
              <span>{item.label}</span>
              {item.hint && <span className={css.hint}>{item.hint}</span>}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
