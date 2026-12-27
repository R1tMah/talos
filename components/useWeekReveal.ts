"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { weekAnchor } from "@/lib/weekAnchor";

/**
 * Brings a week's anchor into view after the next render, so a caller can switch the History
 * view and reveal a week in the same event. Moves focus to the week, so keyboard and screen
 * reader users land there, and flashes it briefly.
 */
export function useWeekReveal() {
  const [pending, setPending] = useState<{ week: string; n: number } | null>(null);
  const flashed = useRef<{ el: HTMLElement; timer: number } | null>(null);

  const reveal = useCallback((week: string) => {
    setPending((p) => ({ week, n: (p?.n ?? 0) + 1 }));
  }, []);

  useEffect(() => {
    if (!pending) return;
    const anchor = document.getElementById(weekAnchor(pending.week));
    if (!anchor) return;
    // In Averages and Entries the anchor sits inside a table row, which is what a user acts on.
    const target = anchor.closest<HTMLElement>(".tr[tabindex]") ?? anchor;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    target.focus({ preventScroll: true });

    if (flashed.current) {
      window.clearTimeout(flashed.current.timer);
      flashed.current.el.classList.remove("weight-history-flash");
    }
    // Restart the animation when the same week is shown twice in a row.
    void target.offsetWidth;
    target.classList.add("weight-history-flash");
    flashed.current = {
      el: target,
      timer: window.setTimeout(() => {
        target.classList.remove("weight-history-flash");
        flashed.current = null;
      }, 1600),
    };
  }, [pending]);

  useEffect(() => () => {
    if (flashed.current) window.clearTimeout(flashed.current.timer);
  }, []);

  return reveal;
}
