"use client";

import { useEffect, type RefObject } from "react";

/**
 * Keeps Chat on its latest message while the space around it changes: the message box growing
 * with a long message or a row of saved spendings, the keyboard opening, a reply's cards or the
 * thinking dots arriving. Only while you're already at the bottom: scrolled up to read, you stay put.
 *
 * Padding changes (the keyboard, the box's height) resize an element's border box, not its
 * content box, hence `border-box`.
 */
export function useStickToBottom(watch: RefObject<HTMLElement | null>[]) {
  useEffect(() => {
    const root = document.documentElement;
    const gap = () => root.scrollHeight - (window.scrollY + window.innerHeight);
    let pinned = gap() < 48;
    const onScroll = () => {
      pinned = gap() < 48;
    };
    const keep = () => {
      if (pinned && gap() > 0) window.scrollTo({ top: root.scrollHeight });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", keep);
    window.visualViewport?.addEventListener("resize", keep);
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(keep);
    for (const ref of watch) if (ref.current) ro?.observe(ref.current, { box: "border-box" });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", keep);
      window.visualViewport?.removeEventListener("resize", keep);
      ro?.disconnect();
    };
    // Once: the refs are stable, and their elements mount with the page.
  }, []);
}
