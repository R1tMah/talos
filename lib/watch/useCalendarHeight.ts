"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { calendarCap, storedCap } from "./calendarCap";

/**
 * The Watch calendar's height. The swiper is as tall as the page on screen (so Today
 * doesn't keep Week's height), up to a cap the owner sets by dragging the handle, kept
 * per source on this device. A page taller than the cap scrolls inside the card.
 * Each page holds one wrapper element; its size is what gets measured.
 */
export function useCalendarHeight(sourceId: string, page: number) {
  const key = `talos.watch.calCap.${sourceId}`;
  const pageEls = useRef<(HTMLDivElement | null)[]>([]);
  const [cap, setCap] = useState<number | null>(null);
  const [height, setHeight] = useState<number | null>(null);
  const drag = useRef<{ y: number; from: number; to: number | null } | null>(null);
  const save = (c: number | null) => (c == null ? localStorage.removeItem(key) : localStorage.setItem(key, String(c)));

  // Read after mount: the server render has no localStorage.
  useEffect(() => setCap(storedCap(localStorage.getItem(key))), [key]);

  const natural = (el: HTMLDivElement | null | undefined) => el?.scrollHeight ?? 0;
  const measure = useCallback(() => {
    const el = pageEls.current[page];
    if (el) setHeight(cap == null ? natural(el) : Math.min(cap, natural(el)));
  }, [page, cap]);
  useLayoutEffect(measure, [measure]);

  // One observer for the card's life; the page refs attach their wrappers as they mount
  // (the pages only render once the calendar has loaded).
  const latest = useRef(measure);
  latest.current = measure;
  const observer = useRef<ResizeObserver | null>(null);
  useEffect(() => () => observer.current?.disconnect(), []);
  const pageRef = useCallback(
    (i: number) => (el: HTMLDivElement | null) => {
      const old = pageEls.current[i]?.firstElementChild;
      if (old) observer.current?.unobserve(old);
      pageEls.current[i] = el;
      if (!el?.firstElementChild || typeof ResizeObserver === "undefined") return;
      observer.current ??= new ResizeObserver(() => latest.current());
      observer.current.observe(el.firstElementChild);
    },
    [],
  );

  const tallest = () => Math.max(...pageEls.current.map(natural));

  const handle = {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { y: e.clientY, from: height ?? natural(pageEls.current[page]), to: cap };
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      if (!drag.current) return;
      drag.current.to = calendarCap(drag.current.from + e.clientY - drag.current.y, tallest());
      setCap(drag.current.to);
    },
    onPointerUp() {
      if (drag.current) save(drag.current.to);
      drag.current = null;
    },
    // Double-tap puts it back to fitting everything.
    onDoubleClick() {
      save(null);
      setCap(null);
    },
  };

  return {
    pageRef,
    swiperStyle: height == null ? undefined : { height },
    pageStyle: cap == null ? undefined : { maxHeight: cap, overflowY: "auto" as const },
    handle,
  };
}
