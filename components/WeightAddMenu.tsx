"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { IconInfo, IconPlus } from "@/components/Icons";
import { WEIGHT_ADD_ITEMS, type WeightAddKind } from "@/lib/weightAddItems";

/**
 * Weight's floating +: a menu of the four things the screen keeps, by name only; the ⓘ in
 * its corner shows a line on what each is (the owner found them always on too much text). The
 * owner chose one entry point over a one-tap weigh-in. Arrow keys, Home and End
 * move between items; Escape, Tab or a click outside closes it. Picking one hands focus back
 * to the button first, so the sheet it opens returns focus there when it closes.
 */
export function WeightAddMenu({ onPick }: { onPick: (kind: WeightAddKind) => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState(false);
  const [place, setPlace] = useState<{ left: number; width: number; top?: number; bottom?: number } | null>(null);

  const close = (refocus = true) => {
    setOpen(false);
    setInfo(false);
    setPlace(null);
    if (refocus) button.current?.focus();
  };

  // Fixed beside the button and kept on screen, flipping above it when there's no room below.
  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const box = button.current?.getBoundingClientRect();
      if (!box) return;
      const width = Math.min(info ? 300 : 180, innerWidth - 16);
      const left = Math.max(8, Math.min(box.right - width, innerWidth - width - 8));
      const height = menu.current?.offsetHeight ?? 0;
      setPlace(
        box.bottom + 4 + height > innerHeight - 8 && box.top > innerHeight - box.bottom
          ? { left, width, bottom: innerHeight - box.top + 4 }
          : { left, width, top: box.bottom + 4 },
      );
    };
    measure();
    addEventListener("resize", measure);
    addEventListener("scroll", measure, true);
    return () => {
      removeEventListener("resize", measure);
      removeEventListener("scroll", measure, true);
    };
  }, [open, info]);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !button.current?.contains(target)) close(false);
    };
    addEventListener("pointerdown", outside, true);
    return () => removeEventListener("pointerdown", outside, true);
  }, [open]);

  const keys = (event: React.KeyboardEvent) => {
    const all = [...(menu.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => all[(i + all.length) % all.length]?.focus();
    if (event.key === "ArrowDown") go(at + 1);
    else if (event.key === "ArrowUp") go(at < 0 ? -1 : at - 1);
    else if (event.key === "Home") go(0);
    else if (event.key === "End") go(-1);
    else if (event.key === "Escape") close();
    else if (event.key === "Tab") return close(false);
    else return;
    // A sheet or the page behind doesn't also act on it.
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className="fab"
        aria-label="Add to Weight"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) (e.preventDefault(), setOpen(true));
        }}
      >
        <IconPlus size={24} />
      </button>
      {open && (
        <div
          ref={menu}
          id={id}
          role="menu"
          aria-label="Add to Weight"
          className="weight-add-menu"
          style={{ opacity: place ? undefined : 0, ...place }}
          onKeyDown={keys}
        >
          {WEIGHT_ADD_ITEMS.map((item) => (
            <button
              key={item.kind}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className="weight-add-item"
              onClick={() => {
                close();
                onPick(item.kind);
              }}
            >
              <span className="weight-add-label">{item.label}</span>
              {info && <span className="weight-add-about">{item.about}</span>}
            </button>
          ))}
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={info}
            aria-label="What these are"
            title="What these are"
            tabIndex={-1}
            className="weight-add-info"
            onClick={() => setInfo((v) => !v)}
          >
            <IconInfo size={18} />
          </button>
        </div>
      )}
    </>
  );
}
